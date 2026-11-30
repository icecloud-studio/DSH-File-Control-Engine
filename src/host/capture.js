/**
 * Turn-end review: capture a mutation target's before-content around file
 * tools, freeze each captured file's post-turn version, and plan/apply the
 * user-confirmed revert. Only the newest finished turn is actionable, and only
 * UTF-8 text the plugin actually captured can be restored.
 */
import { displayPath, normalizePath, pathKey } from './util.js'
import { matchPath } from './rules.js'
import { nonRevertibleOf } from './merge.js'
import { planRevert, versionSnapshotMatches } from './revert.js'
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

  /**
   * Resolve the sandbox policy that must fence a review write. The target
   * session's workspace is the boundary; a persisted payload after a restart
   * has no live session, so use its recorded cwd with the deployment mode.
   */
  const sandboxPolicyFor = (session, cwd) => {
    try {
      const service = ctx.get?.('sandboxPolicy')
      if (service === undefined || typeof service.resolve !== 'function') return undefined
      const resolved = service.resolve(session === undefined ? {} : { session })
      if (session !== undefined || typeof cwd !== 'string' || cwd.length === 0) return resolved
      return { ...resolved, workspaceRoot: cwd }
    } catch {
      return undefined
    }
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
    const decisions = new Map()
    for (const item of Array.isArray(payload?.review?.decisions) ? payload.review.decisions : []) {
      if (item === null || typeof item !== 'object' || typeof item.path !== 'string' || typeof item.status !== 'string') continue
      decisions.set(pathKey(item.path), item.status)
    }
    // Older Hosts could persist the aggregate status before overwriting the
    // per-file decisions with pending values. The aggregate is authoritative;
    // otherwise a fully reverted turn shows its buttons and every click turns
    // into a false changed-after-turn conflict.
    const recordedStatus = payload?.review?.status
    const files = Array.isArray(payload?.files) ? payload.files : []
    const allRevertedWereCaptured = recordedStatus !== 'reverted'
      || files.every(file => file?.changed !== true || typeof file.path !== 'string'
        || captures.get(pathKey(file.path))?.kind === KIND.text)
    if ((recordedStatus === 'reverted' || recordedStatus === 'kept') && allRevertedWereCaptured) {
      for (const file of files) {
        if (file?.changed !== true || typeof file.path !== 'string') continue
        decisions.set(pathKey(file.path), recordedStatus)
      }
      if (payload.review !== undefined) payload.review.decisions = serializeDecisions(decisions)
    }
    const pseudo = { captures, review: { status: payload?.review?.status ?? 'none', decisions, frozen: null } }
    const states = fileStates(pseudo, payload?.files)
    const status = states.length > 0 ? recomputeStatus(pseudo, payload?.files) : (payload?.review?.status ?? 'none')
    if (payload?.review !== undefined) payload.review.status = status
    // A turn can be kept without a before-image, but a revert needs at least
    // one file that can actually be restored.
    const keepAvailable = (status === 'pending' || status === 'partial')
      && states.some(state => state.decision === 'pending' || state.decision === 'failed')
    const hasRevertible = plan.plan.length > 0
    // Conflicts stay openable so the preview can explain them; a plan with no
    // entries at all means there is nothing the button could ever apply.
    const available = status === 'pending' && (hasRevertible || plan.conflicts.length > 0)
    const fileActionsAvailable = (status === 'pending' || status === 'partial')
      && states.some(state => state.decision === 'pending' || state.decision === 'failed')
    let reason
    if (status === 'unavailable') reason = 'history-without-captures'
    else if (status !== 'pending') reason = `already-${status}`
    else if (!available) reason = 'nothing-captured'
    return {
      status,
      available,
      keepAvailable,
      fileActionsAvailable,
      reason,
      isLatest: true,
      running: false,
      capturedCount: captures.size,
      plan: plan.plan,
      conflicts: [...plan.conflicts, ...protectedConflicts],
      nonRevertible,
      skipped,
      fileDecisions: states,
      fromHistory: true,
    }
  }

  /** Whether an atomic-replace error is worth retrying after refreshing the version. */
  const isRetryableWriteError = (error) => {
    const code = typeof error?.code === 'string' ? error.code : ''
    if (code === 'FS_IO_ERROR' || code === 'FS_STALE_VERSION') return true
    return /ReplaceFileW|Win32 1175|\bEIO\b/.test(String(error?.message ?? ''))
  }

  /**
   * Replace an existing file, retrying a transient ReplaceFileW failure. The
   * failed attempt can bump ctime without changing content, so re-stat and
   * require the same size/mtime snapshot before handing the guard a new version.
   */
  const replaceWithRetry = async (target, content, info, sandboxPolicy) => {
    let current = info
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await ctx.fs.writeText(
          target,
          content,
          { kind: 'replaceIfVersion', version: current.version },
          undefined,
          sandboxPolicy,
        )
      } catch (error) {
        if (attempt >= 2 || !isRetryableWriteError(error)) throw error
        await new Promise(resolve => setTimeout(resolve, 30))
        let next
        try {
          next = await ctx.fs.stat(target)
        } catch {
          throw error
        }
        if (next === undefined || !versionSnapshotMatches(current.version, next.version)) throw error
        current = next
      }
    }
  }

  /** Apply a review plan to disk, returning per-file outcomes. */
  const applyPlan = async (plan, cwd, sandboxPolicy) => {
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
          await ctx.fs.writeText(target, item.before, { kind: 'createIfAbsent' }, undefined, sandboxPolicy)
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
          await replaceWithRetry(target, item.before, info, sandboxPolicy)
        } else {
          await ctx.fs.deleteFile(target, { version: info.version }, undefined, sandboxPolicy)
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
    const decisions = new Map((Array.isArray(payload.review?.decisions) ? payload.review.decisions : [])
      .filter(item => item !== null && typeof item.path === 'string')
      .map(item => [pathKey(item.path), item.status]))
    const pending = item => {
      const decision = decisions.get(pathKey(item.path)) ?? 'pending'
      return decision === 'pending' || decision === 'failed'
    }
    const plan = review.plan.filter(pending)
    const conflicts = review.conflicts.filter(pending)
    if (conflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts, results: [] }
    if (plan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const outcome = await applyPlan(plan, payload.cwd, sandboxPolicyFor(sessionOf(payload.sessionId), payload.cwd))
    if (payload.review !== undefined) {
      for (const result of outcome.results) {
        if (typeof result.path === 'string') decisions.set(pathKey(result.path), result.ok === true ? 'reverted' : 'failed')
      }
      payload.review.decisions = serializeDecisions(decisions)
      payload.review.status = outcome.status
    }
    return { code: 'OK', ...outcome }
  }

  /** Serialize a decision map for the persisted payload. */
  const serializeDecisions = (map) => [...map.entries()].map(([path, status]) => ({ path, status }))

  /** Mark a persisted turn reviewed without touching files. */
  const keepFromPayload = (payload) => {
    if (payload?.review === undefined) return undefined
    const decisions = new Map((Array.isArray(payload.review.decisions) ? payload.review.decisions : [])
      .filter(item => item !== null && typeof item.path === 'string')
      .map(item => [pathKey(item.path), item.status]))
    const changed = (Array.isArray(payload.files) ? payload.files : []).filter(file => file?.changed === true && typeof file.path === 'string')
    for (const file of changed) {
      const key = pathKey(file.path)
      const decision = decisions.get(key) ?? 'pending'
      if (decision === 'pending' || decision === 'failed') decisions.set(key, 'kept')
    }
    payload.review.decisions = serializeDecisions(decisions)
    const states = changed.map(file => decisions.get(pathKey(file.path)) ?? 'pending')
    if (states.length === 0) payload.review.status = 'kept'
    else if (states.every(status => status === 'kept')) payload.review.status = 'kept'
    else if (states.every(status => status === 'reverted')) payload.review.status = 'reverted'
    else payload.review.status = 'partial'
    return payload.review.status
  }

  /** Per-file decision for a persisted turn. */
  const fileActionFromPayload = async (payload, path, action) => {
    if (payload?.review === undefined) return { code: 'REVIEW_UNAVAILABLE', reason: 'history-without-captures', results: [] }
    const review = await buildReviewFromPayload(payload)
    const fileState = review.fileDecisions.find(item => pathKey(item.path) === pathKey(path))
    if (fileState === undefined) return { code: 'FILE_NOT_FOUND', results: [] }
    if (!review.fileActionsAvailable) return { code: 'REVIEW_UNAVAILABLE', reason: review.reason ?? `already-${review.status}`, results: [] }
    if (fileState.decision !== 'pending' && fileState.decision !== 'failed') {
      return { code: 'ALREADY_DECIDED', decision: fileState.decision, results: [] }
    }
    const decisions = new Map((Array.isArray(payload.review.decisions) ? payload.review.decisions : [])
      .filter(item => item !== null && typeof item.path === 'string')
      .map(item => [pathKey(item.path), item.status]))
    if (action === 'keep') {
      decisions.set(pathKey(path), 'kept')
      payload.review.decisions = serializeDecisions(decisions)
      const pseudo = { captures: new Map(), review: { status: payload.review.status, decisions, frozen: null } }
      // Rebuild captures for status computation only.
      const captures = new Map()
      for (const entry of Array.isArray(payload.review.captures) ? payload.review.captures : []) {
        if (entry !== null && typeof entry.path === 'string') captures.set(pathKey(entry.path), entry)
      }
      pseudo.captures = captures
      payload.review.status = recomputeStatus(pseudo, payload.files)
      return { code: 'OK', status: payload.review.status, decision: 'kept', results: [] }
    }
    if (action !== 'revert') return { code: 'INVALID_ACTION', results: [] }
    if (fileState.revertible !== true) return { code: 'NOT_REVERTIBLE', reason: fileState.reason ?? 'no-before-image', results: [] }
    const captures = new Map()
    for (const entry of Array.isArray(payload.review.captures) ? payload.review.captures : []) {
      if (entry !== null && typeof entry.path === 'string') captures.set(pathKey(entry.path), entry)
    }
    const key = pathKey(path)
    const capture = captures.get(key)
    if (capture === undefined || capture.kind !== KIND.text) return { code: 'NOT_REVERTIBLE', reason: fileState.reason, results: [] }
    const current = new Map()
    try {
      const target = await ctx.fs.resolve(capture.path, { cwd: payload.cwd })
      const info = await ctx.fs.stat(target)
      current.set(key, { exists: info !== undefined, version: info?.version })
    } catch {
      current.set(key, { exists: false, version: undefined })
    }
    const plan = planRevert(new Map([[key, capture]]), current)
    const rule = plan.plan.length > 0 ? matchPath(plan.plan[0].path, state.compiledRules) : undefined
    if (rule !== undefined) return { code: 'REVERT_CONFLICT', conflicts: [{ path: capture.path, display: capture.display, reason: 'protected' }], results: [] }
    if (plan.conflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts: plan.conflicts, results: [] }
    if (plan.plan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const outcome = await applyPlan(plan.plan, payload.cwd, sandboxPolicyFor(sessionOf(payload.sessionId), payload.cwd))
    decisions.set(key, outcome.status === 'reverted' ? 'reverted' : 'failed')
    payload.review.decisions = serializeDecisions(decisions)
    const pseudo = { captures, review: { status: payload.review.status, decisions, frozen: null } }
    payload.review.status = recomputeStatus(pseudo, payload.files)
    return { code: 'OK', status: payload.review.status, decision: outcome.status === 'reverted' ? 'reverted' : 'failed', results: outcome.results }
  }

  /** Apply the persisted review after a restart. */
  /** Per-file decisions live on the review object; initialize old records. */
  const decisionsOf = (record) => {
    if (record.review === undefined) record.review = { status: 'pending', frozen: null, decisions: new Map() }
    if (!(record.review.decisions instanceof Map)) record.review.decisions = new Map()
    return record.review.decisions
  }

  /** Browser-facing decision state for every changed file. */
  const fileStates = (record, files) => {
    const decisions = decisionsOf(record)
    const states = []
    for (const file of Array.isArray(files) ? files : []) {
      if (file?.changed !== true || typeof file.path !== 'string') continue
      const key = pathKey(file.path)
      const capture = record.captures instanceof Map ? record.captures.get(key) : undefined
      const decision = decisions.get(key) ?? 'pending'
      let reason
      let revertible = false
      if (capture === undefined) {
        reason = 'shell-or-external'
      } else if (capture.kind !== KIND.text) {
        reason = capture.kind
      } else if (capture.afterExists === undefined) {
        reason = 'unknown-after-state'
      } else if (capture.afterExists === false && typeof capture.before !== 'string') {
        // A missing before-image means the file did not exist when the turn
        // first touched it. If it is also gone now, it was created and deleted
        // within the turn, so there is nothing the plan could apply.
        reason = 'created-then-deleted'
      } else {
        revertible = true
      }
      states.push({
        path: file.path,
        display: file.display,
        decision,
        revertible,
        reason,
      })
    }
    return states
  }

  /** Recompute the aggregate status from per-file decisions. */
  const recomputeStatus = (record, files) => {
    const states = fileStates(record, files)
    if (states.length === 0) return record.review.status
    let status
    if (states.some(state => state.decision === 'pending' || state.decision === 'failed')) status = 'pending'
    else if (states.every(state => state.decision === 'reverted')) status = 'reverted'
    else if (states.every(state => state.decision === 'kept')) status = 'kept'
    else status = 'partial'
    record.review.status = status
    return status
  }

  const markDecision = (record, path, status) => {
    decisionsOf(record).set(pathKey(path), status)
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
    const states = fileStates(record, files)
    const status = states.length > 0 ? recomputeStatus(record, files) : (record.review?.status ?? 'pending')
    const pendingState = states.some(state => state.decision === 'pending' || state.decision === 'failed')
    // A turn can be kept without a before-image, but a revert needs at least
    // one file that can actually be restored.
    const keepAvailable = isLatest && !running
      && (status === 'pending' || status === 'partial')
      && pendingState
    const hasRevertible = plan.plan.length > 0
    // Conflicts stay openable so the preview can explain them; a plan with no
    // entries at all means there is nothing the button could ever apply.
    const available = isLatest && !running && status === 'pending'
      && (hasRevertible || plan.conflicts.length > 0)
    const fileActionsAvailable = isLatest && !running
      && (status === 'pending' || status === 'partial')
      && pendingState
    let reason
    if (!isLatest) reason = latest === undefined ? 'no-finished-turn' : 'not-latest-turn'
    else if (running) reason = 'session-running'
    else if (status !== 'pending') reason = `already-${status}`
    else if (!available) reason = 'nothing-captured'
    return {
      status,
      available,
      keepAvailable,
      fileActionsAvailable,
      reason,
      isLatest,
      running,
      capturedCount: captures.size,
      plan: plan.plan,
      conflicts: [...plan.conflicts, ...protectedConflicts],
      nonRevertible,
      skipped,
      fileDecisions: states,
    }
  }

  /** Mark all still-pending files of a turn as kept. */
  const keep = (sessionId, turn, files) => {
    const record = ledger.turn(sessionId, turn)
    if (record === undefined) return undefined
    if (record.review === undefined) record.review = { status: 'pending', frozen: null, decisions: new Map() }
    const decisions = decisionsOf(record)
    if (Array.isArray(files) && files.length > 0) {
      for (const file of files) {
        if (file?.changed !== true || typeof file.path !== 'string') continue
        const key = pathKey(file.path)
        const decision = decisions.get(key) ?? 'pending'
        if (decision === 'pending' || decision === 'failed') decisions.set(key, 'kept')
      }
      recomputeStatus(record, files)
    } else {
      for (const entry of record.captures.values()) {
        const key = pathKey(entry.path)
        const decision = decisions.get(key) ?? 'pending'
        if (decision === 'pending' || decision === 'failed') decisions.set(key, 'kept')
      }
      record.review.status = 'kept'
    }
    return record.review.status
  }

  /** Keep or revert exactly one changed file of the latest finished turn. */
  const fileAction = async (sessionId, turn, path, action, files) => {
    const record = ledger.turn(sessionId, turn)
    if (record === undefined) return { code: 'TURN_NOT_FOUND', results: [] }
    if (record.review?.frozen !== null && record.review?.frozen !== undefined) {
      try {
        await record.review.frozen
      } catch {
        // Continue with conservative version data.
      }
    }
    const review = await buildReview(sessionId, turn, files)
    if (review === undefined) return { code: 'TURN_NOT_FOUND', results: [] }
    const fileState = review.fileDecisions.find(item => pathKey(item.path) === pathKey(path))
    if (fileState === undefined) return { code: 'FILE_NOT_FOUND', results: [] }
    if (!review.fileActionsAvailable) return { code: 'REVIEW_UNAVAILABLE', reason: review.reason ?? `already-${review.status}`, results: [] }
    if (fileState.decision !== 'pending' && fileState.decision !== 'failed') {
      return { code: 'ALREADY_DECIDED', decision: fileState.decision, results: [] }
    }
    if (action === 'keep') {
      markDecision(record, fileState.path, 'kept')
      const status = recomputeStatus(record, files)
      return { code: 'OK', status, decision: 'kept', results: [] }
    }
    if (action !== 'revert') return { code: 'INVALID_ACTION', results: [] }
    if (fileState.revertible !== true) return { code: 'NOT_REVERTIBLE', reason: fileState.reason ?? 'no-before-image', results: [] }
    const key = pathKey(fileState.path)
    const capture = record.captures.get(key)
    if (capture === undefined || capture.kind !== KIND.text) return { code: 'NOT_REVERTIBLE', reason: fileState.reason, results: [] }
    const session = sessionOf(sessionId)
    const cwd = session === undefined ? undefined : cwdOf(session)
    const current = new Map()
    try {
      const target = await ctx.fs.resolve(capture.path, { cwd })
      const info = await ctx.fs.stat(target)
      current.set(key, { exists: info !== undefined, version: info?.version })
    } catch {
      current.set(key, { exists: false, version: undefined })
    }
    const plan = planRevert(new Map([[key, capture]]), current)
    const rule = plan.plan.length > 0 ? matchPath(plan.plan[0].path, state.compiledRules) : undefined
    if (rule !== undefined) {
      return { code: 'REVERT_CONFLICT', conflicts: [{ path: capture.path, display: capture.display, reason: 'protected' }], results: [] }
    }
    if (plan.conflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts: plan.conflicts, results: [] }
    if (plan.plan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const outcome = await applyPlan(plan.plan, cwd, sandboxPolicyFor(session, cwd))
    markDecision(record, capture.path, outcome.status === 'reverted' ? 'reverted' : 'failed')
    const status = recomputeStatus(record, files)
    return { code: 'OK', status, decision: outcome.status === 'reverted' ? 'reverted' : 'failed', results: outcome.results }
  }

  /** Apply the revert plan, stopping at nothing: every file reports its own outcome. */
  const revert = async (sessionId, turn) => {
    const session = sessionOf(sessionId)
    const record = ledger.turn(sessionId, turn)
    if (session === undefined || record === undefined) return { code: 'SESSION_NOT_LIVE', results: [] }
    const review = await buildReview(sessionId, turn, [])
    if (review === undefined) return { code: 'TURN_NOT_FOUND', results: [] }
    if (!review.available) return { code: 'REVIEW_UNAVAILABLE', reason: review.reason, results: [] }
    const decisions = decisionsOf(record)
    const pendingPlan = review.plan.filter(item => {
      const decision = decisions.get(pathKey(item.path)) ?? 'pending'
      return decision === 'pending' || decision === 'failed'
    })
    const pendingConflicts = review.conflicts.filter(item => {
      const decision = decisions.get(pathKey(item.path)) ?? 'pending'
      return decision === 'pending' || decision === 'failed'
    })
    if (pendingConflicts.length > 0) return { code: 'REVERT_CONFLICT', conflicts: pendingConflicts, results: [] }
    if (pendingPlan.length === 0) return { code: 'NOTHING_TO_REVERT', results: [] }
    const cwd = cwdOf(session)
    const outcome = await applyPlan(pendingPlan, cwd, sandboxPolicyFor(session, cwd))
    for (const result of outcome.results) {
      if (typeof result.path === 'string') markDecision(record, result.path, result.ok === true ? 'reverted' : 'failed')
    }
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
    fileActionFromPayload,
    revert,
    keep,
    fileAction,
    cwdOf,
    sessionOf,
    isRunning,
  }
}
