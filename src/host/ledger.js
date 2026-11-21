/**
 * Turn ledger: folds durable session events into per-turn file activity,
 * replays committed history on demand, and keeps the bounded per-session cache
 * the panel and routes read. The session log stays the only source of truth.
 */
import { classifyCall } from './classify.js'
import { pathKey, truncate } from './util.js'

const LIMITS = Object.freeze({ touches: 500, searches: 100, shell: 100, denied: 100, others: 100 })

/** Create the empty record for one turn. */
function createTurn(turn, time) {
  return {
    turn,
    startedAt: typeof time === 'number' ? time : Date.now(),
    ended: false,
    reads: [],
    writes: [],
    deletes: [],
    searches: [],
    shell: [],
    others: [],
    denied: [],
    changesSeq: null,
    truncated: false,
    captures: new Map(),
    selfDiffs: new Map(),
    review: { status: 'pending', frozen: null, decisions: new Map() },
  }
}

/** Push a touch while enforcing the per-turn cap. */
function pushTouch(turn, list, path, via, seq) {
  if (list.length >= LIMITS.touches) {
    turn.truncated = true
    return undefined
  }
  if (typeof path !== 'string' || path.length === 0) return undefined
  const entry = { path, seq, via: typeof via === 'string' ? via : 'tool', ok: true }
  list.push(entry)
  return entry
}

/** Push an entry into a capped bucket. */
function pushCapped(turn, list, entry, cap) {
  if (list.length >= cap) {
    turn.truncated = true
    return undefined
  }
  list.push(entry)
  return entry
}

/**
 * Create the ledger over one Host context.
 * @param ctx - Host context (sessions/agents required).
 * @param state - plugin state (config and compiled rules).
 */
export function createLedger(ctx, state) {
  const byId = new Map()
  const turnEndHooks = new Set()
  const disposers = []
  const warn = (message) => {
    try {
      ctx.logger?.warn?.(message)
    } catch {
      // Logging must never break folding.
    }
  }

  const turnRecord = (entry, turn) => {
    const existing = entry.turns.get(turn)
    if (existing !== undefined) return existing
    const record = createTurn(turn, Date.now())
    entry.turns.set(turn, record)
    entry.order.push(turn)
    while (entry.order.length > state.config.retentionTurns) {
      const oldest = entry.order.shift()
      entry.turns.delete(oldest)
      for (const [callId, pending] of entry.pending) {
        if (pending.turn === oldest) entry.pending.delete(callId)
      }
    }
    return record
  }

  const currentTurn = (session) => {
    try {
      const boundary = ctx.agents.turnBoundaryOf(session)
      if (typeof boundary?.lastTurn === 'number' && boundary.lastTurn > 0) return boundary.lastTurn
    } catch {
      // Fall through to the latest recorded turn.
    }
    const entry = byId.get(session.id)
    return entry === undefined ? 0 : (entry.order.at(-1) ?? 0)
  }

  const fold = (entry, event) => {
    if (!Number.isSafeInteger(event.seq) || event.seq <= entry.lastSeq) return
    entry.lastSeq = event.seq
    const data = event.data
    switch (event.type) {
      case 'turn/start': {
        if (Number.isSafeInteger(data?.turn)) turnRecord(entry, data.turn)
        return
      }
      case 'tool/call': {
        if (!Number.isSafeInteger(data?.turn) || typeof data.name !== 'string') return
        const record = turnRecord(entry, data.turn)
        const classification = classifyCall(data.name, data.arguments)
        const refs = { reads: [], writes: [], deletes: [], searches: [] }
        for (const item of classification.reads) {
          const ref = pushTouch(record, record.reads, item.path, item.via, event.seq)
          if (ref !== undefined) refs.reads.push(ref)
        }
        for (const item of classification.writes) {
          const ref = pushTouch(record, record.writes, item.path, item.via, event.seq)
          if (ref !== undefined) refs.writes.push(ref)
        }
        for (const item of classification.deletes) {
          const ref = pushTouch(record, record.deletes, item.path, item.via, event.seq)
          if (ref !== undefined) refs.deletes.push(ref)
        }
        for (const item of classification.searches) {
          const ref = pushCapped(record, record.searches, { ...item, seq: event.seq, ok: true }, LIMITS.searches)
          if (ref !== undefined) refs.searches.push(ref)
        }
        for (const item of classification.shell) {
          pushCapped(record, record.shell, { ...item, command: truncate(item.command, 300), seq: event.seq, ok: true }, LIMITS.shell)
        }
        for (const item of classification.others) {
          pushCapped(record, record.others, { ...item, seq: event.seq, ok: true }, LIMITS.others)
        }
        entry.pending.set(data.callId, {
          turn: data.turn,
          tool: data.name,
          refs,
          paths: [...classification.reads, ...classification.writes, ...classification.deletes].map(item => item.path),
        })
        return
      }
      case 'tool/result': {
        if (!Number.isSafeInteger(data?.turn)) return
        const record = turnRecord(entry, data.turn)
        const callId = data?.message?.source?.callId ?? data?.message?.toolCallId
        const pending = callId === undefined ? undefined : entry.pending.get(callId)
        if (pending === undefined) return
        entry.pending.delete(callId)
        const failed = data?.message?.isError === true || data?.error !== undefined
        if (failed) {
          for (const ref of [...pending.refs.reads, ...pending.refs.writes, ...pending.refs.deletes]) ref.ok = false
          for (const ref of pending.refs.searches) ref.ok = false
        }
        // The durable `tool/result.error` is the ToolErrorInfo itself
        // ({ name, code, reason }), not a wrapper with an `info` field.
        const denialInfo = data?.error
        if (failed && denialInfo?.code === 'PROTECTED_PATH') {
          const path = pending.paths[0] ?? ''
          recordDenial(entry.session, {
            callId,
            tool: pending.tool,
            path,
            display: path,
            rule: typeof denialInfo.reason === 'string' ? denialInfo.reason : '',
          }, data.turn)
        }
        return
      }
      case 'workspace/changes': {
        if (!Number.isSafeInteger(data?.turn)) return
        turnRecord(entry, data.turn).changesSeq = event.seq
        return
      }
      case 'turn/end': {
        if (!Number.isSafeInteger(data?.turn)) return
        const record = turnRecord(entry, data.turn)
        record.ended = true
        for (const [callId, pending] of entry.pending) {
          if (pending.turn === data.turn) entry.pending.delete(callId)
        }
        for (const hook of turnEndHooks) {
          try {
            hook(entry.session, record)
          } catch (error) {
            warn(`file-control-engine: turn-end hook failed: ${error instanceof Error ? error.message : String(error)}`)
          }
        }
        return
      }
      default:
        return
    }
  }

  const ensure = (session) => {
    if (session === undefined || session === null || typeof session.id !== 'string') return undefined
    let entry = byId.get(session.id)
    if (entry === undefined) {
      entry = {
        sessionId: session.id,
        session,
        cwd: typeof session.header?.cwd === 'string' ? session.header.cwd : undefined,
        lastSeq: -1,
        turns: new Map(),
        order: [],
        pending: new Map(),
        denialKeys: new Set(),
      }
      byId.set(session.id, entry)
    } else {
      entry.session = session
      if (entry.cwd === undefined && typeof session.header?.cwd === 'string') entry.cwd = session.header.cwd
    }
    const total = Number(session.seq)
    if (!Number.isSafeInteger(total) || total <= 0) return entry
    const from = entry.lastSeq + 1
    if (from >= total) return entry
    try {
      const events = session.snapshotEvents(from, total)
      for (const event of events) fold(entry, event)
    } catch (error) {
      warn(`file-control-engine: session replay failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    return entry
  }

  const recordDenial = (session, denial, explicitTurn) => {
    if (session === undefined || denial === undefined) return
    const entry = ensure(session)
    if (entry === undefined) return
    const key = `${denial.callId ?? 'call'}:${pathKey(String(denial.path ?? ''))}`
    if (entry.denialKeys.has(key)) return
    entry.denialKeys.add(key)
    // Replay knows the durable event's turn; live guard calls fall back to the
    // agent's current turn. Never attribute a replayed denial to a later turn.
    const turn = Number.isSafeInteger(explicitTurn) ? explicitTurn : currentTurn(session)
    const record = turnRecord(entry, turn)
    pushCapped(record, record.denied, {
      tool: typeof denial.tool === 'string' ? denial.tool : 'tool',
      path: String(denial.path ?? ''),
      display: String(denial.display ?? denial.path ?? ''),
      rule: String(denial.rule ?? ''),
      seq: Number.isSafeInteger(entry.lastSeq) ? entry.lastSeq + 1 : 0,
      callId: denial.callId,
    }, LIMITS.denied)
  }

  const turnOf = (sessionId, turn) => byId.get(sessionId)?.turns.get(turn)

  const api = {
    ensure,
    fold,
    recordDenial,
    get: (sessionId) => byId.get(sessionId),
    sessionOf: (sessionId) => byId.get(sessionId)?.session,
    turn: turnOf,
    turns: (sessionId) => {
      const entry = byId.get(sessionId)
      if (entry === undefined) return []
      return entry.order.map(turn => entry.turns.get(turn)).filter(record => record !== undefined)
    },
    latest: (sessionId) => {
      const entry = byId.get(sessionId)
      return entry === undefined ? undefined : entry.order.map(turn => entry.turns.get(turn)).at(-1)
    },
    latestEnded: (sessionId) => {
      const entry = byId.get(sessionId)
      if (entry === undefined) return undefined
      for (let index = entry.order.length - 1; index >= 0; index -= 1) {
        const record = entry.turns.get(entry.order[index])
        if (record !== undefined && record.ended) return record
      }
      return undefined
    },
    addCapture: (sessionId, turn, entry) => {
      const record = turnOf(sessionId, turn)
      if (record === undefined) return false
      const key = pathKey(entry.path)
      if (record.captures.has(key)) return false
      record.captures.set(key, entry)
      return true
    },
    captures: (sessionId, turn) => turnOf(sessionId, turn)?.captures,
    onTurnEnd: (hook) => {
      turnEndHooks.add(hook)
      return () => turnEndHooks.delete(hook)
    },
    onSessionEvent: () => {
      const dispose = ctx.on('session/event', (session, event) => {
        try {
          const entry = ensure(session)
          if (entry !== undefined) fold(entry, event)
        } catch (error) {
          warn(`file-control-engine: event fold failed: ${error instanceof Error ? error.message : String(error)}`)
        }
      })
      disposers.push(dispose)
      const disposeAgent = ctx.on('agent/created', (payload) => {
        try {
          ensure(payload?.agent?.session)
        } catch (error) {
          warn(`file-control-engine: agent replay failed: ${error instanceof Error ? error.message : String(error)}`)
        }
      })
      disposers.push(disposeAgent)
      const disposeSession = ctx.on('session/disposed', (session) => {
        byId.delete(session.id)
      })
      disposers.push(disposeSession)
    },
    dispose: () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          // Best-effort teardown.
        }
      }
      disposers.length = 0
      turnEndHooks.clear()
      byId.clear()
    },
  }
  return api
}
