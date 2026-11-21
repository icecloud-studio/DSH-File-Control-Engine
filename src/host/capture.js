/**
 * Turn-end review: capture a mutation target's before-content around file
 * tools, freeze each captured file's post-turn version, and plan/apply the
 * user-confirmed revert. Only the newest finished turn is actionable, and only
 * UTF-8 text the plugin actually captured can be restored.
 */
import { displayPath, normalizePath, pathKey } from './util.js'
import { matchPath } from './rules.js'
import { nonRevertibleOf } from './merge.js'
import { planRevert } from './revert.js'
import { diffText } from './textdiff.js'

/** Entry kinds recorded for a capture attempt. */
const KIND = {
  text: 'text',
  binary: 'skip-binary',
  large: 'skip-large',
  failed: 'skip-failed',
  limit: 'skip-limit',
  memory: 'skip-memory',
  directory: 'skip-directory',
}

const MAX_SKIPS = 20

/**
 * Create the capture/review controller.
 * @param ctx - Host context with `fs`, `workingDirectory`, `agents`, `sessions`.
 * @param state - plugin state (config, compiled rules).
 * @param ledger - turn ledger.
 */
export function createCapture(ctx, state, ledger) {
  const capturedBytes = new Map()

  // Release the per-session accounting when a session goes away.
  try {
    ctx.effect(() => ctx.on('session/disposed', session => {
      if (typeof session?.id === 'string') capturedBytes.delete(session.id)
    }))
  } catch {
    // The event may not exist in a minimal test context.
  }

  const warn = (message) => {
    try {
      ctx.logger?.warn?.(message)
    } catch {
      // Logging must never break a tool call.
    }
  }

  const cwdOf = (session) => {
    try {
      const value = ctx.workingDirectory.get(session)
      if (typeof value === 'string' && value.length > 0) return value
    } catch {
      // Fall back to the durable header.
    }
    return typeof session?.header?.cwd === 'string' ? session.header.cwd : undefined
  }

  const turnOfSession = (session) => {
    try {
      const boundary = ctx.agents.turnBoundaryOf(session)
      if (typeof boundary?.lastTurn === 'number' && boundary.lastTurn > 0) return boundary.lastTurn
    } catch {
      // Fall through to the ledger's newest turn.
    }
    return ledger.latest(session.id)?.turn
  }

  const sessionOf = (sessionId) => {
    try {
      return ctx.sessions.get(sessionId)
    } catch {
      return undefined
    }
  }

  const isRunning = (sessionId) => {
    try {
      return ctx.agents.get(sessionId)?.status === 'running'
    } catch {
      return false
    }
  }

  const addEntry = (sessionId, turn, entry) => {
    if (!ledger.addCapture(sessionId, turn, entry)) return
    if (entry.kind === KIND.text && typeof entry.before === 'string') {
      // JS strings are UTF-16; count a conservative two bytes per code unit.
      capturedBytes.set(sessionId, (capturedBytes.get(sessionId) ?? 0) + entry.before.length * 2)
    }
    if (entry.kind !== KIND.text) {
      const record = ledger.turn(sessionId, turn)
      if (record !== undefined) {
        const current = record.review?.skips ?? 0
        if (current < MAX_SKIPS && record.review !== undefined) record.review.skips = current + 1
      }
    }
  }

  /** Release before-images that are older than the configured review window. */
  const pruneCaptures = (sessionId) => {
    const keep = Math.max(1, state.config.review.retainTurns)
    const ended = ledger.turns(sessionId).filter(record => record.ended === true)
    const keepSet = new Set(ended.slice(-keep).map(record => record.turn))
    for (const record of ledger.turns(sessionId)) {
      if (keepSet.has(record.turn)) continue
      for (const entry of record.captures.values()) {
        if (entry.kind !== KIND.text || typeof entry.before !== 'string') continue
        capturedBytes.set(sessionId, Math.max(0, (capturedBytes.get(sessionId) ?? 0) - entry.before.length * 2))
      }
      record.captures.clear()
      if (record.review !== undefined) record.review.frozen = null
    }
  }

  /**
   * Capture the pre-mutation content of one path, once per turn.
   * @param exec - the tool execution (signal and agent are required).
   * @param rawPaths - raw path arguments of the mutation tool.
   */
  const captureBefore = async (exec, rawPaths) => {
    if (state.config.review.revertEnabled !== true) return
    const session = exec?.agent?.session
    if (session === undefined || session === null) return
    const turn = turnOfSession(session)
    if (!Number.isSafeInteger(turn)) return
    const record = ledger.turn(session.id, turn)
    if (record === undefined) return
    const cwd = cwdOf(session)
    const limit = state.config.review.maxFiles
    const seen = new Set()
    for (const rawPath of Array.isArray(rawPaths) ? rawPaths : []) {
      if (typeof rawPath !== 'string' || rawPath.length === 0) continue
      const absolute = normalizePath(rawPath, cwd)
      if (absolute === undefined) continue
      const key = pathKey(absolute)
      if (seen.has(key) || record.captures.has(key)) continue
      seen.add(key)
      if (record.captures.size >= limit + MAX_SKIPS) continue
      if (record.captures.size >= limit) {
        addEntry(session.id, turn, { path: absolute, display: displayPath(absolute, cwd), before: null, kind: KIND.limit })
        continue
      }
      const base = { path: absolute, display: displayPath(absolute, cwd) }
      try {
        const target = await ctx.fs.resolve(absolute, { cwd, signal: exec.signal })
        const info = await ctx.fs.stat(target, exec.signal)
        if (info === undefined) {
          addEntry(session.id, turn, { ...base, before: null, kind: KIND.text })
          continue
        }
        if (info.type !== 'file') {
          addEntry(session.id, turn, { ...base, before: null, kind: KIND.directory })
          continue
        }
        if (typeof info.size === 'number' && info.size > state.config.review.maxFileBytes) {
          addEntry(session.id, turn, { ...base, before: null, kind: KIND.large })
          continue
        }
        const text = await ctx.fs.readText(target, exec.signal)
        if (typeof text !== 'string' || text.includes('\u0000')) {
          addEntry(session.id, turn, { ...base, before: null, kind: KIND.binary })
          continue
        }
        const bytes = text.length * 2
        if ((capturedBytes.get(session.id) ?? 0) + bytes > state.config.review.maxMemoryBytes) {
          addEntry(session.id, turn, { ...base, before: null, kind: KIND.memory })
          continue
        }
        addEntry(session.id, turn, { ...base, before: text, beforeVersion: info.version, kind: KIND.text })
      } catch (error) {
        warn(`file-control-engine: capture failed for ${absolute}: ${error instanceof Error ? error.message : String(error)}`)
        addEntry(session.id, turn, { ...base, before: null, kind: KIND.failed })
      }
    }
  }

  /**
   * Build the review view for a persisted payload. The caller has already
   * established that the payload is the latest persisted turn.
   * @param payload - history payload.
   */
  const buildReviewFromPayload = async (payload) => {
    const captures = new Map()
    for (const entry of Array.isArray(payload?.review?.captures) ? payload.review.captures : []) {
      if (entry === null || typeof entry !== 'object' || typeof entry.path !== 'string') continue
      captures.set(pathKey(entry.path), entry)
    }
    const cwd = payload?.cwd
    const current = new Map()
    for (const [key, entry] of captures) {
      if (entry.kind !== KIND.text) continue
      try {
        const target = await ctx.fs.resolve(entry.path, { cwd })
        const info = await ctx.fs.stat(target)
        current.set(key, { exists: info !== undefined, version: info?.version })
      } catch {
        current.set(key, { exists: false, version: undefined })
      }
    }
    const plan = planRevert(captures, current)
    const protectedConflicts = []
    for (const item of plan.plan) {
      const rule = matchPath(item.path, state.compiledRules)
      if (rule !== undefined) protectedConflicts.push({ path: item.path, display: item.display, reason: 'protected' })
    }
    const nonRevertible = nonRevertibleOf(Array.isArray(payload?.files) ? payload.files : [], new Set(captures.keys()))
    const skipped = [...plan.skipped]
    for (const entry of captures.values()) {
      if (entry.kind === KIND.text) continue
      if (skipped.some(item => pathKey(item.path) === pathKey(entry.path))) continue
      skipped.push({ path: entry.path, display: entry.display, reason: entry.kind })
    }
    const status = payload?.review?.status ?? 'none'
    const available = status === 'pending'
    let reason
    if (!available) reason = status === 'unavailable' ? 'history-without-captures' : `already-${status}`
    else if (plan.plan.length === 0 && plan.conflicts.length === 0) reason = 'nothing-captured'
    return {
      status,
      available,
      reason,
      isLatest: true,
      running: false,
      capturedCount: captures.size,
      plan: plan.plan,
      conflicts: [...plan.conflicts, ...protectedConflicts],
      nonRevertible,
      skipped,
      fromHistory: true,
    }
  }

  /** Apply a review plan to disk, returning per-file outcomes. */
  const applyPlan = async (plan, cwd) => {
    const results = []
    for (const item of plan) {
      const rule = matchPath(item.path, state.compiledRules)
      if (rule !== undefined) {
        results.push({ path: item.path, display: item.display, ok: false, error: 'protected' })
        continue
      }
      try {
        const target = await ctx.fs.resolve(item.path, { cwd })
        const info = await ctx.fs.stat(target)
        if (item.expected === 'create') {
          if (info !== undefined) {
            results.push({ path: item.path, display: item.display, ok: false, error: 'recreated-after-turn' })
            continue
          }
          await ctx.fs.writeText(target, item.before, { kind: 'createIfAbsent' })
          results.push({ path: item.path, display: item.display, ok: true })
          continue
        }
        if (info === undefined) {
          results.push({ path: item.path, display: item.display, ok: false, error: 'missing' })
          continue
        }
        if (typeof item.version === 'string' && info.version !== item.version) {
          results.push({ path: item.path, display: item.display, ok: false, error: 'changed-after-turn' })
          continue
        }
        if (item.action === 'restore' && typeof item.before === 'string') {
          await ctx.fs.writeText(target, item.before, { kind: 'replaceIfVersion', version: info.version })
        } else {
          await ctx.fs.deleteFile(target, { version: info.version })
        }
        results.push({ path: item.path, display: item.display, ok: true })
      } catch (error) {
        results.push({
          path: item.path,
          display: item.display,
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    const failed = results.filter(result => result.ok !== true)
    return { status: failed.length === 0 ? 'reverted' : 'partial', results }
  }

  /** Apply the persisted review after a restart. */
  const revertFromPayload = async (payload) => {
    const review = await buildReviewFromPayload(payload)
    if (!review.available) return { code: 'REVIEW_UNAVAILABLE', reason: review.reason, results: [] }
    if (review.conflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts: review.conflicts, results: [] }
    if (review.plan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const outcome = await applyPlan(review.plan, payload.cwd)
    if (payload.review !== undefined) payload.review.status = outcome.status
    return { code: 'OK', ...outcome }
  }

  /** Mark a persisted turn reviewed without touching files. */
  const keepFromPayload = (payload) => {
    if (payload?.review === undefined) return undefined
    if (payload.review.status === 'pending') payload.review.status = 'kept'
    return payload.review.status
  }

  /** Freeze each captured file's state right after the turn ends. */
  const onTurnEnd = (session, record) => {
    if (record === undefined) return
    // Release before-images outside the review window before freezing this turn.
    pruneCaptures(session.id)
    if (state.config.review.revertEnabled !== true) {
      record.review.status = 'disabled'
      return
    }
    if (record.captures.size === 0) {
      record.review.status = 'none'
      return
    }
    record.review.status = 'pending'
    const cwd = cwdOf(session)
    const task = (async () => {
      const service = ctx.get('workspaceChanges')
      let summary
      try {
        summary = service === undefined || record.changesSeq === null
          ? null
          : service.summary(session.id, record.changesSeq)
      } catch {
        summary = null
      }
      const summaryKeys = new Set()
      for (const file of Array.isArray(summary?.files) ? summary.files : []) {
        if (typeof file?.path !== 'string') continue
        const absolute = normalizePath(file.path, cwd)
        if (absolute !== undefined) summaryKeys.add(pathKey(absolute))
      }
      record.selfDiffs.clear()
      let nextIndex = Array.isArray(summary?.files) ? summary.files.length : 0
      for (const [key, entry] of record.captures) {
        if (entry.kind !== KIND.text) continue
        try {
          const target = await ctx.fs.resolve(entry.path, { cwd })
          const info = await ctx.fs.stat(target)
          entry.afterExists = info !== undefined
          entry.afterVersion = info?.version
          if (state.config.review.selfDiff !== true || summaryKeys.has(key) || info === undefined) {
            if (info === undefined && state.config.review.selfDiff === true && summaryKeys.has(key) === false) {
              const diff = diffText(entry.before, null, {
                path: entry.path,
                display: entry.display,
                maxLines: state.config.review.maxSelfDiffLines,
              })
              if (diff !== undefined) {
                const added = diff.hunks.reduce((sum, hunk) => sum + hunk.newLines, 0)
                const deleted = diff.hunks.reduce((sum, hunk) => sum + hunk.oldLines, 0)
                record.selfDiffs.set(key, { index: nextIndex, added, deleted, diff })
                nextIndex += 1
              }
            }
            continue
          }
          if (typeof info.size === 'number' && info.size > state.config.review.maxFileBytes) continue
          const after = await ctx.fs.readText(target)
          if (typeof after !== 'string' || after.includes('\u0000')) continue
          const diff = diffText(entry.before, after, {
            path: entry.path,
            display: entry.display,
            maxLines: state.config.review.maxSelfDiffLines,
          })
          if (diff === undefined) continue
          const added = diff.hunks.reduce((sum, hunk) => sum + hunk.newLines, 0)
          const deleted = diff.hunks.reduce((sum, hunk) => sum + hunk.oldLines, 0)
          record.selfDiffs.set(key, { index: nextIndex, added, deleted, diff })
          nextIndex += 1
        } catch {
          entry.afterExists = undefined
          entry.afterVersion = undefined
        }
      }
    })()
    record.review.frozen = task
  }

  /**
   * Build the current review view for one turn.
   * @param sessionId - session id.
   * @param turn - turn number.
   * @param files - merged file rows (used to list non-captured changes).
   * @returns the review view, or undefined when the turn is unknown.
   */
  const buildReview = async (sessionId, turn, files) => {
    const record = ledger.turn(sessionId, turn)
    if (record === undefined) return undefined
    if (record.review?.frozen !== null && record.review?.frozen !== undefined) {
      try {
        await record.review.frozen
      } catch {
        // A failed freeze leaves afterVersion unset; the plan reports conflicts.
      }
    }
    const running = isRunning(sessionId)
    const latest = ledger.latestEnded(sessionId)
    const isLatest = latest !== undefined && latest.turn === turn && record.ended === true
    const captures = record.captures
    const current = new Map()
    const cwd = sessionOf(sessionId) === undefined ? undefined : cwdOf(sessionOf(sessionId))
    for (const [key, entry] of captures) {
      if (entry.kind !== KIND.text) continue
      try {
        const target = await ctx.fs.resolve(entry.path, { cwd })
        const info = await ctx.fs.stat(target)
        current.set(key, { exists: info !== undefined, version: info?.version })
      } catch {
        current.set(key, { exists: false, version: undefined })
      }
    }
    const plan = planRevert(captures, current)
    const protectedConflicts = []
    for (const item of plan.plan) {
      const rule = matchPath(item.path, state.compiledRules)
      if (rule !== undefined) protectedConflicts.push({ path: item.path, display: item.display, reason: 'protected' })
    }
    const nonRevertible = nonRevertibleOf(files, new Set(captures.keys()))
    const skipped = [...plan.skipped]
    for (const entry of captures.values()) {
      if (entry.kind === KIND.text) continue
      if (skipped.some(item => pathKey(item.path) === pathKey(entry.path))) continue
      skipped.push({ path: entry.path, display: entry.display, reason: entry.kind })
    }
    const status = record.review?.status ?? 'pending'
    const available = isLatest && !running && status === 'pending'
    let reason
    if (!isLatest) reason = latest === undefined ? 'no-finished-turn' : 'not-latest-turn'
    else if (running) reason = 'session-running'
    else if (status !== 'pending') reason = `already-${status}`
    else if (plan.plan.length === 0 && plan.conflicts.length === 0) reason = 'nothing-captured'
    return {
      status,
      available,
      reason,
      isLatest,
      running,
      capturedCount: captures.size,
      plan: plan.plan,
      conflicts: [...plan.conflicts, ...protectedConflicts],
      nonRevertible,
      skipped,
    }
  }

  /** Mark a turn reviewed without touching files. */
  const keep = (sessionId, turn) => {
    const record = ledger.turn(sessionId, turn)
    if (record === undefined) return undefined
    if (record.review === undefined) record.review = { status: 'pending', frozen: null }
    if (record.review.status === 'pending') record.review.status = 'kept'
    return record.review.status
  }

  /** Apply the revert plan, stopping at nothing: every file reports its own outcome. */
  const revert = async (sessionId, turn) => {
    const session = sessionOf(sessionId)
    const record = ledger.turn(sessionId, turn)
    if (session === undefined || record === undefined) return { code: 'SESSION_NOT_LIVE', results: [] }
    const review = await buildReview(sessionId, turn, [])
    if (review === undefined) return { code: 'TURN_NOT_FOUND', results: [] }
    if (!review.available) return { code: 'REVIEW_UNAVAILABLE', reason: review.reason, results: [] }
    if (review.conflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts: review.conflicts, results: [] }
    if (review.plan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const cwd = cwdOf(session)
    const outcome = await applyPlan(review.plan, cwd)
    record.review.status = outcome.status
    return { code: 'OK', status: outcome.status, results: outcome.results }
  }

  return {
    captureBefore,
    onTurnEnd,
    buildReview,
    buildReviewFromPayload,
    revertFromPayload,
    keepFromPayload,
    revert,
    keep,
    cwdOf,
    sessionOf,
    isRunning,
  }
}
