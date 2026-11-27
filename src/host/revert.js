/**
 * Pure conflict planning for the turn-end keep/revert review.
 */
import { pathKey } from './util.js'

/**
 * Whether two version tokens describe the same file content. The local
 * backend's token is `dev:ino:size:mtimeNs:ctimeNs`; a failed atomic replace
 * (Windows `ReplaceFileW` error 1175) or a metadata-only change can bump ctime
 * without touching content, so the first four fields are the stable snapshot.
 * Other backends with opaque tokens still require an exact match.
 * @param expected - version recorded at turn end.
 * @param actual - version observed now.
 * @returns whether the content snapshot is unchanged.
 */
export function versionSnapshotMatches(expected, actual) {
  if (expected === actual) return true
  if (typeof expected !== 'string' || typeof actual !== 'string') return false
  const left = expected.split(':')
  const right = actual.split(':')
  if (left.length !== 5 || right.length !== 5) return false
  return left[0] === right[0] && left[1] === right[1]
    && left[2] === right[2] && left[3] === right[3]
}

/**
 * Build the revert plan and its conflicts.
 * @param captures - Map<pathKey, { path, display, before, afterExists, afterVersion, kind }>.
 * @param current - Map<pathKey, { exists: boolean, version?: string }>.
 * @returns `{ plan, conflicts, skipped }`.
 *   `plan` entries: `{ path, display, action, expected, before, version }`.
 */
export function planRevert(captures, current) {
  const plan = []
  const conflicts = []
  const skipped = []
  for (const [key, entry] of captures) {
    if (entry.kind !== 'text' || (typeof entry.before !== 'string' && entry.before !== null)) {
      skipped.push({ path: entry.path, display: entry.display, reason: entry.kind ?? 'unknown' })
      continue
    }
    const now = current.get(key)
    const existsNow = now !== undefined && now.exists === true
    if (entry.afterExists === undefined) {
      conflicts.push({ path: entry.path, display: entry.display, reason: 'unknown-after-state' })
      continue
    }
    if (entry.afterExists === false) {
      if (existsNow) {
        conflicts.push({ path: entry.path, display: entry.display, reason: 'recreated-after-turn' })
        continue
      }
      if (entry.before === null) {
        skipped.push({ path: entry.path, display: entry.display, reason: 'created-then-deleted' })
        continue
      }
      plan.push({ path: entry.path, display: entry.display, action: 'restore', expected: 'create', before: entry.before })
      continue
    }
    if (!existsNow) {
      conflicts.push({ path: entry.path, display: entry.display, reason: 'missing' })
      continue
    }
    if (typeof entry.afterVersion !== 'string' || !versionSnapshotMatches(entry.afterVersion, now.version)) {
      conflicts.push({ path: entry.path, display: entry.display, reason: 'changed-after-turn' })
      continue
    }
    if (entry.before === null) {
      plan.push({ path: entry.path, display: entry.display, action: 'delete', expected: 'replace', version: now.version })
    } else {
      plan.push({ path: entry.path, display: entry.display, action: 'restore', expected: 'replace', before: entry.before, version: now.version })
    }
  }
  return { plan, conflicts, skipped }
}

/** Build a Map keyed by `pathKey` from an iterable of path records. */
export function keyByPath(entries) {
  const map = new Map()
  for (const entry of entries) {
    if (entry !== null && typeof entry === 'object' && typeof entry.path === 'string') map.set(pathKey(entry.path), entry)
  }
  return map
}

/** Merge capture entries and their skip reasons for display. */
export function summarizeCaptures(captures) {
  let text = 0
  const skipped = []
  for (const entry of captures.values()) {
    if (entry.kind === 'text') text += 1
    else skipped.push({ path: entry.path, display: entry.display, reason: entry.kind ?? 'unknown' })
  }
  return { text, skipped }
}
