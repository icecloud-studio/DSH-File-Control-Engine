/**
 * Authenticated browser routes: turn summaries, per-turn activity, diffs,
 * configuration, and the keep/revert review. Registered only when a
 * `connection` is mounted (Web profile); the guard works without them.
 *
 * Route registration runs on the connection-scoped context; every service read
 * and the config-editor entry use the plugin's ROOT context/host, because
 * `ctx.inject()` callbacks run in a nested fiber whose `fiber.entry` is not the
 * profile row entry.
 */
import { publicConfig, validateCandidate } from './config.js'
import { mergeTurn } from './merge.js'
import { compileRules } from './rules.js'
import { saveConfig } from './save.js'
import { displayPath, normalizePath } from './util.js'

/** JSON response with no-store caching. */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Structured error response. */
function failure(code, message, status = 400, details) {
  return json({ error: { code, message, ...(details === undefined ? {} : { details }) } }, status)
}

/** Parse a positive safe integer query value. */
function integerParam(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : undefined
}

/** Resolve a live session and make sure its ledger is built. */
function liveSession(ctx, ledger, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined
  let session
  try {
    session = ctx.sessions.get(sessionId)
  } catch {
    session = undefined
  }
  if (session === undefined) return undefined
  ledger.ensure(session)
  return session
}

/** The session working directory, from the ledger or the durable header. */
function cwdOf(ledger, sessionId, session) {
  const fromLedger = ledger.get(sessionId)?.cwd
  if (typeof fromLedger === 'string' && fromLedger.length > 0) return fromLedger
  return typeof session?.header?.cwd === 'string' ? session.header.cwd : undefined
}

/** Read the workspace-change summary for one turn, if the service is mounted. */
function summaryOf(ctx, sessionId, record) {
  const service = ctx.get('workspaceChanges')
  if (service === undefined || record.changesSeq === null) return null
  try {
    return service.summary(sessionId, record.changesSeq) ?? null
  } catch {
    return null
  }
}

/** Build the merged view for one turn. */
function viewOf(ctx, ledger, sessionId, session, record) {
  const cwd = cwdOf(ledger, sessionId, session)
  const summary = summaryOf(ctx, sessionId, record)
  const merged = mergeTurn(record, summary, cwd)
  return { cwd, summary, merged }
}

/** Per-record merged-count cache: invalidated by the ledger's last seen seq. */
const countsCache = new WeakMap()

/** Counts for the turn catalog; costly merges are reused between panel opens. */
function countsOf(ctx, sessionId, record, cwd) {
  const cached = countsCache.get(record)
  if (cached !== undefined && cached.seq === record.lastSeq && cached.cwd === cwd) return cached.counts
  const merged = mergeTurn(record, summaryOf(ctx, sessionId, record), cwd)
  const counts = {
    changed: merged.changedCount,
    read: merged.readCount,
    blocked: merged.blockedCount,
  }
  countsCache.set(record, { seq: record.lastSeq, cwd, counts })
  return counts
}
/** Browser-facing policy snapshot. */
function policyOf(state) {
  return {
    autoOpen: state.config.autoOpen,
    protection: {
      mode: state.config.protection.mode,
      shellMode: state.config.protection.shellMode,
      rules: state.config.protection.rules.map(rule => ({ path: rule.path, note: rule.note })),
    },
    review: {
      revertEnabled: state.config.review.revertEnabled,
      retainTurns: state.config.review.retainTurns,
      maxMemoryBytes: state.config.review.maxMemoryBytes,
      maxFiles: state.config.review.maxFiles,
      maxFileBytes: state.config.review.maxFileBytes,
    },
    history: { ...state.config.history },
    ui: { ...state.config.ui },
    retentionTurns: state.config.retentionTurns,
  }
}

/** Build the browser response for a persisted turn. */
function turnFromPayload(payload, review) {
  const degraded = ['from-history', ...(Array.isArray(payload.degraded) ? payload.degraded : [])]
  if (payload.summary === null) degraded.push('changes-unavailable')
  return {
    turn: payload.turn,
    ended: true,
    startedAt: payload.startedAt,
    reads: payload.reads ?? [],
    writes: payload.writes ?? [],
    deletes: payload.deletes ?? [],
    searches: payload.searches ?? [],
    shell: payload.shell ?? [],
    others: payload.others ?? [],
    denied: payload.denied ?? [],
    changed: payload.summary === null
      ? null
      : {
        seq: null,
        total: payload.summary.total,
        added: payload.summary.added,
        deleted: payload.summary.deleted,
        files: payload.summary.files.length,
      },
    files: payload.files ?? [],
    counts: payload.counts ?? { changed: 0, read: 0, blocked: 0 },
    review: publicReview(review),
    truncated: false,
    degraded,
    persisted: true,
  }
}

/** Wait for the turn-end freeze/self-diff task when one is still running. */
async function awaitTurnEnd(record) {
  if (record?.review?.frozen !== null && record?.review?.frozen !== undefined) {
    try {
      await record.review.frozen
    } catch {
      // A failed freeze leaves derived data absent; the panel degrades.
    }
  }
}

/** Strip captured file contents from a review view before it reaches the browser. */
function publicReview(review) {
  if (review === undefined || review === null) return null
  return {
    ...review,
    plan: review.plan.map(item => ({
      path: item.path,
      display: item.display,
      action: item.action,
    })),
  }
}

/** Map recorded touches to browser-friendly rows with display paths. */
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

/** Read a JSON request body, answering a structured 400 when it is malformed. */
async function bodyOf(request) {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}

/**
 * Register the routes on the connection service.
 * @param connectionCtx - context that carries `connection`.
 * @param host - `{ ctx, entry }` of the plugin row's root context.
 * @param state - plugin state (config, compiled rules).
 * @param ledger - turn ledger.
 * @param capture - capture/review controller.
 */
export function registerRoutes(connectionCtx, host, state, ledger, capture, history) {
  const store = history ?? {
    load: async () => undefined,
    list: async () => [],
    updateReviewStatus: async () => {},
  }
  const connection = connectionCtx.connection
  if (connection === undefined || connection.fetch === undefined) return
  const ctx = host.ctx

  const handleTurns = async (request) => {
    const url = new URL(request.url, 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const session = liveSession(ctx, ledger, sessionId)
    if (session === undefined) {
      const persisted = await store.list(sessionId)
      if (persisted.length === 0) {
        return failure('SESSION_NOT_LIVE', 'This session is not live and has no persisted history.', 404)
      }
      const latest = persisted.at(-1)
      return json({
        sessionId,
        latestTurn: latest.turn,
        historical: true,
        turns: persisted.map(payload => ({
          turn: payload.turn,
          ended: true,
          startedAt: payload.startedAt,
          reads: (payload.reads ?? []).length,
          writes: (payload.writes ?? []).length,
          deletes: (payload.deletes ?? []).length,
          searches: (payload.searches ?? []).length,
          shell: (payload.shell ?? []).length,
          denied: (payload.denied ?? []).length,
          changed: payload.summary !== null,
          hasReview: Array.isArray(payload.review?.captures)
            && payload.review.captures.some(entry => entry.kind === 'text'),
          reviewStatus: payload.review?.status ?? 'none',
          truncated: false,
          changedFiles: payload.counts?.changed ?? 0,
          readFiles: payload.counts?.read ?? 0,
          blockedFiles: payload.counts?.blocked ?? 0,
          persisted: true,
        })),
        policy: policyOf(state),
      })
    }
    const records = ledger.turns(sessionId)
    const latest = records.at(-1)
    const cwd = cwdOf(ledger, sessionId, session)
    const persisted = await store.list(sessionId)
    const persistedByTurn = new Map(persisted.map(payload => [payload.turn, payload]))
    return json({
      sessionId,
      latestTurn: latest === undefined ? null : latest.turn,
      turns: records.map(record => {
        // The catalog's counts must mean the same thing as the panel's: distinct
        // merged files, not raw tool-call touches. Prefer a persisted turn's
        // counts after a restart (the live summary is gone), otherwise cache.
        const saved = persistedByTurn.get(record.turn)
        const counts = saved?.counts ?? countsOf(ctx, sessionId, record, cwd)
        return {
          turn: record.turn,
          ended: record.ended,
          startedAt: record.startedAt,
          reads: record.reads.length,
          writes: record.writes.length,
          deletes: record.deletes.length,
          searches: record.searches.length,
          shell: record.shell.length,
          denied: record.denied.length,
          changed: record.changesSeq !== null || saved?.summary !== null,
          hasReview: record.captures.size > 0
            || (Array.isArray(saved?.review?.captures) && saved.review.captures.some(entry => entry.kind === 'text')),
          reviewStatus: saved?.review?.status ?? record.review?.status ?? 'none',
          truncated: record.truncated,
          changedFiles: counts.changed,
          readFiles: counts.read,
          blockedFiles: counts.blocked,
          persisted: saved !== undefined || undefined,
        }
      }),
      policy: policyOf(state),
    })
  }

  const handleTurn = async (request) => {
    const url = new URL(request.url, 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const turn = integerParam(url.searchParams.get('turn') ?? '')
    if (turn === undefined) return failure('TURN_INVALID', 'turn must be a non-negative integer.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const persisted = await store.load(sessionId, turn)
    if (record === undefined && persisted === undefined) {
      return session === undefined
        ? failure('SESSION_NOT_LIVE', 'This session is not live and has no persisted history.', 404)
        : failure('TURN_NOT_FOUND', `Turn ${String(turn)} is not recorded for this session.`, 404)
    }
    const liveSummary = record === undefined ? null : summaryOf(ctx, sessionId, record)
    // After a restart the ledger can replay tool activity but not the Host's
    // in-memory comparison or before-images; use the durable turn (files,
    // counts, captures, review decisions). A live record with no captures is
    // such a replay, so its stale review must not shadow the persisted one.
    if (persisted !== undefined
      && (record === undefined || liveSummary === null || record.captures.size === 0)) {
      const review = await capture.buildReviewFromPayload(persisted)
      return json(turnFromPayload(persisted, review))
    }
    if (session === undefined) {
      return failure('SESSION_NOT_LIVE', 'This session is not live and has no persisted turn.', 404)
    }
    await awaitTurnEnd(record)
    const { cwd, summary, merged } = viewOf(ctx, ledger, sessionId, session, record)
    const review = await capture.buildReview(sessionId, turn, merged.files)
    const degraded = []
    if (ctx.get('workspaceChanges') === undefined) degraded.push('no-workspace-changes')
    if (record.changesSeq === null) degraded.push('no-changes-event')
    else if (summary === null) degraded.push('changes-unavailable')
    if (record.truncated) degraded.push('truncated')
    return json({
      turn: record.turn,
      ended: record.ended,
      startedAt: record.startedAt,
      reads: touches(record.reads, cwd),
      writes: touches(record.writes, cwd),
      deletes: touches(record.deletes, cwd),
      searches: record.searches.map(search => ({
        tool: search.tool,
        pattern: search.pattern,
        path: typeof search.path === 'string' ? displayPath(normalizePath(search.path, cwd) ?? search.path, cwd) : undefined,
        include: search.include,
        seq: search.seq,
        ok: search.ok !== false,
      })),
      shell: record.shell.map(entry => ({
        command: entry.command,
        workdir: entry.workdir,
        seq: entry.seq,
        ok: entry.ok !== false,
      })),
      others: record.others.map(entry => ({
        tool: entry.tool,
        path: typeof entry.path === 'string' ? displayPath(normalizePath(entry.path, cwd) ?? entry.path, cwd) : undefined,
        seq: entry.seq,
        ok: entry.ok !== false,
      })),
      denied: record.denied.map(entry => ({
        tool: entry.tool,
        path: entry.display,
        rule: entry.rule,
        seq: entry.seq,
      })),
      changed: summary === null
        ? null
        : { seq: record.changesSeq, total: summary.total, added: summary.added, deleted: summary.deleted, files: summary.files.length },
      files: merged.files,
      counts: { changed: merged.changedCount, read: merged.readCount, blocked: merged.blockedCount },
      review: publicReview(review),
      truncated: record.truncated,
      degraded,
    })
  }

  const handleDiff = async (request) => {
    const url = new URL(request.url, 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const turn = integerParam(url.searchParams.get('turn') ?? '')
    const index = integerParam(url.searchParams.get('index') ?? '')
    if (turn === undefined || index === undefined) return failure('DIFF_INDEX', 'turn and index must be non-negative integers.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const summary = record === undefined ? null : summaryOf(ctx, sessionId, record)
    if (record !== undefined && summary !== null && index < summary.files.length) {
      const service = ctx.get('workspaceChanges')
      if (service === undefined || record.changesSeq === null) {
        return failure('DIFF_UNAVAILABLE', 'Workspace comparisons are not available for this turn.', 409)
      }
      try {
        const diff = await service.diff(sessionId, record.changesSeq, index, request.signal)
        if (diff === undefined) return failure('DIFF_UNAVAILABLE', 'The comparison is no longer available.', 409)
        return json(diff)
      } catch (error) {
        return failure('DIFF_FAILED', error instanceof Error ? error.message : String(error), 409)
      }
    }
    // Self-computed diffs live past the summary indexes; wait for the turn-end
    // task only for those, never for a normal workspace comparison.
    await awaitTurnEnd(record)
    if (record !== undefined && record.selfDiffs instanceof Map) {
      for (const entry of record.selfDiffs.values()) {
        if (entry?.index === index && entry.diff !== undefined) return json(entry.diff)
      }
    }
    if (record !== undefined && summary !== null && index < summary.files.length) {
      return failure('DIFF_UNAVAILABLE', 'The workspace comparison is no longer available.', 409)
    }
    const persisted = await store.load(sessionId, turn)
    if (persisted === undefined) {
      return failure('TURN_NOT_FOUND', `Turn ${String(turn)} is not recorded.`, 404)
    }
    const diff = persisted.diffs?.[index]
    if (diff === undefined) {
      return failure('DIFF_UNAVAILABLE', 'No persisted comparison is available for this file.', 409)
    }
    return json(diff)
  }

  const handleConfigGet = async () => json({ config: publicConfig(state.config) })

  const handleConfigPost = async (request) => {
    const body = await bodyOf(request)
    if (body === undefined) return failure('INVALID_JSON', 'The request body is not valid JSON.', 400)
    const candidate = body !== null && typeof body === 'object' && 'config' in body ? body.config : body
    let next
    try {
      next = validateCandidate(candidate)
    } catch (error) {
      return failure('INVALID_CONFIG', error instanceof Error ? error.message : String(error), 400)
    }
    const saved = await saveConfig(host, next)
    if (saved.ok !== true) {
      return failure(saved.code ?? 'SAVE_FAILED', saved.message ?? 'The configuration could not be saved.', saved.code === 'NO_EDITOR' ? 501 : 409)
    }
    state.config = next
    state.compiledRules = compileRules(next.protection.rules)
    return json({ config: publicConfig(state.config), pending: saved.pending === true })
  }

  const handleConfig = async (request) => request.method === 'POST' ? handleConfigPost(request) : handleConfigGet()

  const handlePreview = async (request) => {
    const body = await bodyOf(request)
    if (body === undefined) return failure('INVALID_JSON', 'The request body is not valid JSON.', 400)
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
    const turn = integerParam(String(body?.turn ?? ''))
    if (turn === undefined) return failure('TURN_INVALID', 'turn must be a non-negative integer.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const payload = await store.load(sessionId, turn)
    if (record !== undefined && (record.captures.size > 0 || payload === undefined)) {
      const { merged } = viewOf(ctx, ledger, sessionId, session, record)
      const review = await capture.buildReview(sessionId, turn, merged.files)
      if (review !== undefined) return json(publicReview(review))
    }
    if (payload !== undefined) {
      return json(publicReview(await capture.buildReviewFromPayload(payload)))
    }
    return failure('TURN_NOT_FOUND', 'This turn is not recorded.', 404)
  }

  const handleKeep = async (request) => {
    const body = await bodyOf(request)
    if (body === undefined) return failure('INVALID_JSON', 'The request body is not valid JSON.', 400)
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
    const turn = integerParam(String(body?.turn ?? ''))
    if (turn === undefined) return failure('TURN_INVALID', 'turn must be a non-negative integer.', 400)
    let status
    let decisions
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    if (record !== undefined) {
      await awaitTurnEnd(record)
      const { merged } = viewOf(ctx, ledger, sessionId, session, record)
      status = capture.keep(sessionId, turn, merged.files)
      const review = await capture.buildReview(sessionId, turn, merged.files)
      decisions = review?.fileDecisions?.map(item => ({ path: item.path, status: item.decision }))
    }
    const payload = await store.load(sessionId, turn)
    if (payload !== undefined) {
      const persistedStatus = capture.keepFromPayload(payload)
      if (persistedStatus !== undefined) {
        await store.updateReviewStatus(sessionId, turn, persistedStatus, payload.review?.decisions)
        status = persistedStatus
        decisions = payload.review?.decisions
      }
    }
    if (status === undefined) return failure('TURN_NOT_FOUND', 'This turn is not recorded.', 404)
    if (record !== undefined && decisions !== undefined) {
      await store.updateReviewStatus(sessionId, turn, status, decisions)
    }
    return json({ status, decisions })
  }

  const handleRevert = async (request) => {
    const body = await bodyOf(request)
    if (body === undefined) return failure('INVALID_JSON', 'The request body is not valid JSON.', 400)
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
    const turn = integerParam(String(body?.turn ?? ''))
    if (turn === undefined) return failure('TURN_INVALID', 'turn must be a non-negative integer.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const payload = await store.load(sessionId, turn)
    const live = record !== undefined && (record.captures.size > 0 || payload === undefined)
    let outcome
    if (live) {
      outcome = await capture.revert(sessionId, turn)
    } else if (payload !== undefined) {
      outcome = await capture.revertFromPayload(payload)
    } else {
      return failure('TURN_NOT_FOUND', 'This turn is not recorded.', 404)
    }
    if (outcome.code === 'OK' && !live && payload !== undefined) {
      await store.updateReviewStatus(sessionId, turn, outcome.status, payload.review?.decisions)
    }
    if (outcome.code === 'OK' && live && record !== undefined) {
      const { merged } = viewOf(ctx, ledger, sessionId, session, record)
      const review = await capture.buildReview(sessionId, turn, merged.files)
      const decisions = review?.fileDecisions?.map(item => ({ path: item.path, status: item.decision }))
      if (record.review !== undefined) record.review.status = outcome.status
      await store.updateReviewStatus(sessionId, turn, outcome.status, decisions)
    }
    if (outcome.code === 'REVERT_CONFLICT') {
      return failure('REVERT_CONFLICT', 'Some files changed after the turn ended; the revert was refused.', 409, { conflicts: outcome.conflicts })
    }
    if (outcome.code === 'REVIEW_UNAVAILABLE') {
      return failure('REVIEW_UNAVAILABLE', `This turn cannot be reverted (${String(outcome.reason)}).`, 409)
    }
    if (outcome.code === 'NOTHING_TO_REVERT') return failure('NOTHING_TO_REVERT', 'This turn has no revertible file.', 400)
    if (outcome.code !== 'OK') return failure(outcome.code, 'The turn is not available for a revert.', 404)
    return json({ status: outcome.status, results: outcome.results })
  }

  const handleFileAction = async (request) => {
    const body = await bodyOf(request)
    if (body === undefined) return failure('INVALID_JSON', 'The request body is not valid JSON.', 400)
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId : ''
    const turn = integerParam(String(body?.turn ?? ''))
    const path = typeof body?.path === 'string' ? body.path : ''
    const action = body?.action
    if (turn === undefined || path.length === 0) return failure('FILE_ACTION_INVALID', 'turn and path are required.', 400)
    if (action !== 'keep' && action !== 'revert') return failure('FILE_ACTION_INVALID', 'action must be keep or revert.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const payload = await store.load(sessionId, turn)
    let outcome
    let decisions
    if (record !== undefined && (record.captures.size > 0 || payload === undefined)) {
      await awaitTurnEnd(record)
      const { merged } = viewOf(ctx, ledger, sessionId, session, record)
      outcome = await capture.fileAction(sessionId, turn, path, action, merged.files)
      if (outcome.code === 'OK') {
        const review = await capture.buildReview(sessionId, turn, merged.files)
        decisions = review?.fileDecisions?.map(item => ({ path: item.path, status: item.decision }))
        await store.updateReviewStatus(sessionId, turn, outcome.status, decisions)
      }
    } else {
      if (payload === undefined) return failure('TURN_NOT_FOUND', 'This turn is not recorded.', 404)
      outcome = await capture.fileActionFromPayload(payload, path, action)
      if (outcome.code === 'OK') {
        decisions = payload.review?.decisions
        await store.updateReviewStatus(sessionId, turn, outcome.status, decisions)
      }
    }
    if (outcome.code === 'OK') {
      return json({ status: outcome.status, decision: outcome.decision, decisions, results: outcome.results })
    }
    if (outcome.code === 'FILE_NOT_FOUND') return failure('FILE_NOT_FOUND', 'This file is not part of the turn.', 404)
    if (outcome.code === 'ALREADY_DECIDED') return failure('ALREADY_DECIDED', `This file is already ${String(outcome.decision)}.`, 409)
    if (outcome.code === 'NOT_REVERTIBLE') return failure('NOT_REVERTIBLE', `This file cannot be reverted (${String(outcome.reason)}).`, 409)
    if (outcome.code === 'REVERT_CONFLICT') {
      return failure('REVERT_CONFLICT', 'This file changed after the turn ended; the revert was refused.', 409, { conflicts: outcome.conflicts })
    }
    if (outcome.code === 'NOTHING_TO_REVERT') return failure('NOTHING_TO_REVERT', 'This file has nothing to revert.', 400)
    if (outcome.code === 'REVIEW_UNAVAILABLE') {
      return failure('REVIEW_UNAVAILABLE', `This turn cannot be reviewed (${String(outcome.reason)}).`, 409)
    }
    return failure(outcome.code ?? 'FILE_ACTION_FAILED', 'The file action could not be applied.', 400)
  }

  const handleFile = async (request) => {
    const url = new URL(request.url, 'http://localhost')
    const sessionId = url.searchParams.get('sessionId') ?? ''
    const turn = integerParam(url.searchParams.get('turn') ?? '')
    const index = integerParam(url.searchParams.get('index') ?? '')
    if (turn === undefined || index === undefined) return failure('FILE_INDEX', 'turn and index must be non-negative integers.', 400)
    const session = liveSession(ctx, ledger, sessionId)
    const record = session === undefined ? undefined : ledger.turn(sessionId, turn)
    const persisted = await store.load(sessionId, turn)
    await awaitTurnEnd(record)
    let files
    let cwd
    if (record !== undefined) {
      const summary = summaryOf(ctx, sessionId, record)
      if (summary !== null || persisted === undefined) {
        files = mergeTurn(record, summary, cwdOf(ledger, sessionId, session)).files
        cwd = cwdOf(ledger, sessionId, session)
      }
    }
    if (files === undefined && persisted !== undefined) {
      files = persisted.files ?? []
      cwd = persisted.cwd
    }
    if (files === undefined) return failure('TURN_NOT_FOUND', `Turn ${String(turn)} is not recorded.`, 404)
    const file = files.find(item => item.index === index)
    if (file === undefined || typeof file.path !== 'string') {
      return failure('FILE_NOT_FOUND', 'This turn has no file at that index.', 404)
    }
    const base = { sessionId, turn, index, path: file.path, display: file.display, mark: file.mark, lineLimit: state.config.ui.maxFileLines }
    try {
      const target = await ctx.fs.resolve(file.path, { cwd, signal: request.signal })
      const info = await ctx.fs.stat(target, request.signal)
      if (info === undefined) return json({ ...base, missing: true })
      if (info.type !== 'file') return json({ ...base, binary: true, size: info.size })
      if (typeof info.size === 'number' && info.size > state.config.ui.maxFileBytes) {
        return json({ ...base, oversized: true, size: info.size, limit: state.config.ui.maxFileBytes })
      }
      const content = await ctx.fs.readText(target, request.signal)
      if (typeof content !== 'string' || content.includes('\u0000')) {
        return json({ ...base, binary: true, size: info.size })
      }
      return json({ ...base, size: info.size, content })    } catch (error) {
      return failure('FILE_READ_FAILED', error instanceof Error ? error.message : String(error), 409)
    }
  }

  const routes = [
    { path: '/api/file-control.turns', methods: ['GET'], requestBody: 'buffered', fetch: handleTurns },
    { path: '/api/file-control.turn', methods: ['GET'], requestBody: 'buffered', fetch: handleTurn },
    { path: '/api/file-control.file', methods: ['GET'], requestBody: 'buffered', fetch: handleFile },
    { path: '/api/file-control.diff', methods: ['GET'], requestBody: 'buffered', fetch: handleDiff },
    { path: '/api/file-control.config', methods: ['GET', 'POST'], requestBody: 'buffered', fetch: handleConfig },
    { path: '/api/file-control.review/preview', methods: ['POST'], requestBody: 'buffered', fetch: handlePreview },
    { path: '/api/file-control.review/file', methods: ['POST'], requestBody: 'buffered', fetch: handleFileAction },
    { path: '/api/file-control.review/keep', methods: ['POST'], requestBody: 'buffered', fetch: handleKeep },
    { path: '/api/file-control.review/revert', methods: ['POST'], requestBody: 'buffered', fetch: handleRevert },
  ]
  connectionCtx.effect(() => {
    const disposers = []
    for (const route of routes) {
      try {
        disposers.push(connection.fetch.register(route))
      } catch (error) {
        ctx.logger?.warn?.(`file-control-engine: route ${route.path} failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    return () => {
      for (const dispose of disposers) {
        if (typeof dispose === 'function') dispose()
      }
    }
  })
}
