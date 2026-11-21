/**
 * Pure conflict planning for the turn-end keep/revert review.
 */
import { pathKey } from './util.js'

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
    if (typeof entry.afterVersion !== 'string' || now.version !== entry.afterVersion) {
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
