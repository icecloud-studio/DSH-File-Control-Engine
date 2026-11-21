/**
 * Durable history for the newest finished turn(s): the merged panel payload,
 * the workspace diffs, and (in `full` mode) the captured before-images needed
 * to review/revert after a Host restart. Storage is one JSON file per turn;
 * writes and retention are bounded by the user's settings.
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { displayPath, normalizePath } from './util.js'
import { mergeTurn } from './merge.js'

/** Payload schema version. */
const VERSION = 1
/** Diff generation stops after this long per file. */
const DIFF_TIMEOUT_MS = 2000

/** Filesystem root for history payloads. */
export function historyRoot() {
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.length > 0
    ? process.env.DSH_HOME
    : join(homedir(), '.dsh')
  return join(home, 'state', 'file-control-engine', 'history')
}

/** Safe directory name for a session id. */
export function sessionDirName(sessionId) {
  return String(sessionId).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 160)
}

/** Safe turn payload filename. */
export function turnFileName(turn) {
  return `turn-${String(turn)}.json`
}

/** Map recorded touches to browser-friendly rows. */
function touches(list, cwd) {
  return (Array.isArray(list) ? list : []).map(entry => {
    const absolute = normalizePath(entry.path, cwd) ?? entry.path
    return {
      path: absolute,
      display: displayPath(absolute, cwd),
      via: entry.via,
      seq: entry.seq,
      ok: entry.ok !== false,
    }
  })
}

/** Browser-facing search rows. */
function searches(list, cwd) {
  return (Array.isArray(list) ? list : []).map(search => ({
    tool: search.tool,
    pattern: search.pattern,
    path: typeof search.path === 'string' ? displayPath(normalizePath(search.path, cwd) ?? search.path, cwd) : undefined,
    include: search.include,
    seq: search.seq,
    ok: search.ok !== false,
  }))
}

/** Sanitized summary; keeps only fields the panel/diff needs. */
function sanitizeSummary(summary) {
  if (summary === null || typeof summary !== 'object' || !Array.isArray(summary.files)) return null
  return {
    total: Number.isSafeInteger(summary.total) ? summary.total : summary.files.length,
    added: Number.isSafeInteger(summary.added) ? summary.added : 0,
    deleted: Number.isSafeInteger(summary.deleted) ? summary.deleted : 0,
    files: summary.files.map(file => ({
      path: String(file?.path ?? ''),
      display: typeof file?.display === 'string' ? file.display : undefined,
      added: Number.isSafeInteger(file?.added) ? file.added : 0,
      deleted: Number.isSafeInteger(file?.deleted) ? file.deleted : 0,
      binary: file?.binary === true ? true : undefined,
      oversized: file?.oversized === true ? true : undefined,
    })),
  }
}

/** Serialize only text captures, dropping content the size cap excludes. */
function serializeCaptures(captures, maxFileBytes) {
  const out = []
  for (const entry of captures instanceof Map ? captures.values() : []) {
    if (entry === null || typeof entry !== 'object') continue
    if (entry.kind !== 'text') {
      out.push({ path: entry.path, display: entry.display, kind: entry.kind, before: null })
      continue
    }
    if (typeof entry.before === 'string' && entry.before.length * 2 > maxFileBytes) {
      out.push({ path: entry.path, display: entry.display, kind: 'skip-large', before: null })
      continue
    }
    out.push({
      path: entry.path,
      display: entry.display,
      kind: entry.kind,
      before: typeof entry.before === 'string' ? entry.before : null,
      beforeVersion: entry.beforeVersion,
      afterExists: entry.afterExists,
      afterVersion: entry.afterVersion,
    })
  }
  return out
}

/**
 * Create the history store.
 * @param ctx - Host context (workspaceChanges, logger).
 * @param state - plugin state (config, compiled rules).
 * @param ledger - turn ledger.
 */
export function createHistory(ctx, state, ledger) {
  const root = historyRoot()
  const cache = new Map()
  const queues = new Map()
  const warn = (message) => {
    try {
      ctx.logger?.warn?.(message)
    } catch {
      // Never break the Host.
    }
  }
  const mode = () => state.config.history.mode

  const sessionDir = (sessionId) => join(root, sessionDirName(sessionId))

  const queue = (sessionId, task) => {
    const previous = queues.get(sessionId) ?? Promise.resolve()
    const next = previous.then(task, task)
    queues.set(sessionId, next.catch(() => {}))
    return next
  }

  const load = async (sessionId, turn) => {
    if (mode() === 'off') return undefined
    const cached = cache.get(sessionId)?.get(turn)
    if (cached !== undefined) return cached
    try {
      const text = await readFile(join(sessionDir(sessionId), turnFileName(turn)), 'utf8')
      const payload = JSON.parse(text)
      if (payload === null || typeof payload !== 'object' || payload.version !== VERSION) return undefined
      if (payload.sessionId !== sessionId || payload.turn !== turn) return undefined
      const byTurn = cache.get(sessionId) ?? new Map()
      byTurn.set(turn, payload)
      cache.set(sessionId, byTurn)
      return payload
    } catch {
      return undefined
    }
  }

  const list = async (sessionId) => {
    if (mode() === 'off') return []
    let names
    try {
      names = await readdir(sessionDir(sessionId))
    } catch {
      return []
    }
    const out = []
    for (const name of names) {
      const match = /^turn-(\d+)\.json$/.exec(name)
      if (match === null) continue
      const payload = await load(sessionId, Number(match[1]))
      if (payload !== undefined) out.push(payload)
    }
    out.sort((left, right) => left.turn - right.turn)
    return out
  }

  const latest = async (sessionId) => {
    const turns = await list(sessionId)
    return turns.at(-1)
  }

  const prune = async (sessionId) => {
    const dir = sessionDir(sessionId)
    let names
    try {
      names = (await readdir(dir)).filter(name => /^turn-\d+\.json$/.test(name))
    } catch {
      return
    }
    const files = []
    for (const name of names) {
      const match = /^turn-(\d+)\.json$/.exec(name)
      if (match === null) continue
      const path = join(dir, name)
      try {
        const info = await stat(path)
        files.push({ name, path, size: info.size, turn: Number(match[1]) })
      } catch {
        // Ignore a file that vanished.
      }
    }
    files.sort((left, right) => left.turn - right.turn)
    const keep = Math.max(1, state.config.history.turns)
    while (files.length > keep) {
      const file = files.shift()
      try {
        await rm(file.path, { force: true })
      } catch {
        // Best effort.
      }
    }
    let total = files.reduce((sum, file) => sum + file.size, 0)
    while (files.length > 1 && total > state.config.history.maxSessionBytes) {
      const file = files.shift()
      total -= file.size
      try {
        await rm(file.path, { force: true })
      } catch {
        // Best effort.
      }
    }
  }

  const write = async (payload) => {
    const dir = sessionDir(payload.sessionId)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const target = join(dir, turnFileName(payload.turn))
    const temporary = `${target}.tmp-${process.pid}-${Date.now()}`
    await writeFile(temporary, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, target)
    const byTurn = cache.get(payload.sessionId) ?? new Map()
    byTurn.set(payload.turn, payload)
    cache.set(payload.sessionId, byTurn)
  }

  /** Fetch one diff, bounded by the per-file byte cap and a timeout. */
  const diffOf = async (sessionId, seq, index, maxDiffBytes) => {
    const service = ctx.get('workspaceChanges')
    if (service === undefined) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DIFF_TIMEOUT_MS)
    try {
      const diff = await service.diff(sessionId, seq, index, controller.signal)
      if (diff === undefined) return undefined
      if (JSON.stringify(diff).length * 2 > maxDiffBytes) return undefined
      return diff
    } catch {
      return undefined
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Persist one finished turn. Called fire-and-forget from the turn-end hook.
   * @param session - session carrying the turn.
   * @param record - ledger turn record.
   */
  const persistTurn = async (session, record) => {
    if (mode() === 'off' || record?.ended !== true) return
    const sessionId = session?.id
    if (typeof sessionId !== 'string' || sessionId.length === 0) return
    // Replay of an old turn must not overwrite the payload captured live.
    if (await load(sessionId, record.turn) !== undefined) return
    // The capture controller freezes post-turn versions asynchronously; persist
    // only after those versions are known so conflict checks survive a restart.
    if (record.review?.frozen !== null && record.review?.frozen !== undefined) {
      try {
        await record.review.frozen
      } catch {
        // Missing versions make the persisted plan conservative.
      }
    }
    const cwd = ledger.get(sessionId)?.cwd ?? (typeof session.header?.cwd === 'string' ? session.header.cwd : undefined)
    const service = ctx.get('workspaceChanges')
    let summary = null
    if (service !== undefined && record.changesSeq !== null) {
      try {
        summary = sanitizeSummary(service.summary(sessionId, record.changesSeq))
      } catch {
        summary = null
      }
    }
    // A replayed read-only turn has neither a comparison nor before-images;
    // there is nothing worth persisting (and it would displace a useful turn).
    if (summary === null && record.captures.size === 0) return
    const merged = mergeTurn(record, summary, cwd)
    const payload = {
      version: VERSION,
      sessionId,
      turn: record.turn,
      ended: true,
      startedAt: record.startedAt,
      endedAt: Date.now(),
      cwd,
      summary,
      files: merged.files,
      counts: { changed: merged.changedCount, read: merged.readCount, blocked: merged.blockedCount },
      reads: touches(record.reads, cwd),
      writes: touches(record.writes, cwd),
      deletes: touches(record.deletes, cwd),
      searches: searches(record.searches, cwd),
      shell: record.shell.map(entry => ({ command: entry.command, workdir: entry.workdir, seq: entry.seq, ok: entry.ok !== false })),
      others: record.others.map(entry => ({
        tool: entry.tool,
        path: typeof entry.path === 'string' ? displayPath(normalizePath(entry.path, cwd) ?? entry.path, cwd) : undefined,
        seq: entry.seq,
        ok: entry.ok !== false,
      })),
      denied: record.denied.map(entry => ({ tool: entry.tool, path: entry.display, rule: entry.rule, seq: entry.seq })),
      review: mode() === 'full' && state.config.review.revertEnabled === true
        ? {
          status: record.review?.status ?? 'pending',
          captures: serializeCaptures(record.captures, state.config.history.maxFileBytes),
          decisions: record.review?.decisions instanceof Map
            ? [...record.review.decisions.entries()].map(([path, status]) => ({ path, status }))
            : [],
        }
        : { status: 'unavailable', captures: [], decisions: [] },
      diffs: {},
      degraded: [],
    }
    if (summary !== null && service !== undefined && record.changesSeq !== null) {
      const count = Math.min(summary.files.length, state.config.history.maxFiles)
      for (let index = 0; index < count; index += 1) {
        const diff = await diffOf(sessionId, record.changesSeq, index, state.config.history.maxDiffBytes)
        if (diff !== undefined) payload.diffs[index] = diff
      }
    }
    if (record.selfDiffs instanceof Map) {
      for (const entry of record.selfDiffs.values()) {
        if (entry === null || typeof entry !== 'object' || entry.diff === undefined) continue
        if (JSON.stringify(entry.diff).length * 2 > state.config.history.maxDiffBytes) continue
        payload.diffs[entry.index] = entry.diff
      }
    }
    // Prefer captures for rollback; shed diffs first when the turn exceeds its cap.
    let text = JSON.stringify(payload)
    if (text.length * 2 > state.config.history.maxTurnBytes) {
      payload.diffs = {}
      payload.degraded.push('diffs-dropped')
      text = JSON.stringify(payload)
    }
    while (text.length * 2 > state.config.history.maxTurnBytes && payload.review.captures.length > 1) {
      payload.review.captures.pop()
      payload.degraded.push('captures-trimmed')
      text = JSON.stringify(payload)
    }
    if (text.length * 2 > state.config.history.maxTurnBytes) {
      payload.review = { status: payload.review.status, captures: [] }
      payload.degraded.push('history-too-large')
      text = JSON.stringify(payload)
    }
    if (text.length * 2 > state.config.history.maxSessionBytes) {
      warn(`file-control-engine: turn ${record.turn} exceeds the history session cap; not persisted`)
      return
    }
    await queue(sessionId, async () => {
      await write(payload)
      await prune(sessionId)
    })
  }

  /** Update the persisted review status and optional per-file decisions. */
  const updateReviewStatus = (sessionId, turn, status, decisions) => queue(sessionId, async () => {
    const payload = await load(sessionId, turn)
    if (payload === undefined) return
    payload.review.status = status
    if (Array.isArray(decisions)) payload.review.decisions = decisions
    await write(payload)
    await prune(sessionId)
  })

  return { persistTurn, load, latest, list, updateReviewStatus, root, mode }
}
