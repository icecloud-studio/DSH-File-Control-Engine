/**
 * Merge one turn's recorded tool activity with the Host's workspace-change
 * summary into the rows the panel renders. Pure; the summary is optional so a
 * non-git workspace still gets tool-level rows with a degraded marker.
 */
import { displayPath, isInside, normalizePath, pathKey } from './util.js'

const MARK_ORDER = { M: 0, A: 1, D: 2, B: 3, R: 4 }

/** Create or reuse a row for one normalized absolute path. */
function ensureRow(rows, absolute, displayHint) {
  const key = pathKey(absolute)
  let row = rows.get(key)
  if (row === undefined) {
    row = {
      path: absolute,
      display: typeof displayHint === 'string' && displayHint.length > 0 ? displayHint : absolute,
      ops: [],
      read: false,
      changed: false,
      blocked: false,
      failed: false,
      added: 0,
      deleted: 0,
      summary: false,
    }
    rows.set(key, row)
  } else if (typeof displayHint === 'string' && displayHint.length > 0) {
    row.display = displayHint
  }
  return row
}

/** Add an operation once. */
function addOp(row, op) {
  if (!row.ops.includes(op)) row.ops.push(op)
}

/** Heuristic mark; the client refines it from the per-file comparison. */
function markOf(row) {
  if (row.blocked) return 'B'
  if (!row.changed) return 'R'
  if (row.hint === 'add') return 'A'
  if (row.hint === 'delete') return 'D'
  if (row.summary) {
    if (row.deleted > 0 && row.added === 0) return 'D'
    if (row.added > 0 && row.deleted === 0) return 'M'
  }
  return 'M'
}

/**
 * Build the merged file rows.
 * @param record - one `TurnRecord` from the ledger.
 * @param summary - `WorkspaceChangesSummary` for the turn, or null.
 * @param cwd - session working directory, used to resolve relative paths.
 * @returns `{ files, changedCount, readCount, blockedCount }`.
 */
export function mergeTurn(record, summary, cwd) {
  const rows = new Map()
  if (summary !== null && typeof summary === 'object' && Array.isArray(summary.files)) {
    summary.files.forEach((file, index) => {
      if (file === null || typeof file !== 'object' || typeof file.path !== 'string') return
      const absolute = normalizePath(file.path, cwd) ?? file.path
      const row = ensureRow(rows, absolute, file.display)
      row.changed = true
      row.summary = true
      row.index = index
      row.added = Number.isSafeInteger(file.added) ? file.added : 0
      row.deleted = Number.isSafeInteger(file.deleted) ? file.deleted : 0
      if (file.binary === true) row.binary = true
      if (file.oversized === true) row.oversized = true
      addOp(row, 'write')
    })
  }

  const touchRows = (touches, op, hint) => {
    for (const touch of Array.isArray(touches) ? touches : []) {
      if (touch === null || typeof touch !== 'object' || typeof touch.path !== 'string') continue
      const absolute = normalizePath(touch.path, cwd)
      if (absolute === undefined) continue
      const row = ensureRow(rows, absolute, displayPath(absolute, cwd))
      addOp(row, op)
      if (op === 'read') row.read = true
      // A denied or failed mutation never changed the file; it stays a failed
      // attempt (or becomes a blocked row through the denial bucket below).
      if ((op === 'write' || op === 'delete') && touch.ok !== false) row.changed = true
      if (touch.ok === false) row.failed = true
      if (typeof hint === 'string') {
        if (hint === 'add') row.hint = 'add'
        else if (hint === 'delete') row.hint = 'delete'
        else if (row.hint === undefined && hint === 'write') row.hint = 'write'
      }
      if (typeof touch.via === 'string' && touch.via.includes('add')) row.hint = 'add'
      if (typeof touch.via === 'string' && touch.via.includes('delete')) row.hint = 'delete'
    }
  }
  touchRows(record?.reads, 'read')
  touchRows(record?.writes, 'write')
  touchRows(record?.deletes, 'delete', 'delete')
  for (const denial of Array.isArray(record?.denied) ? record.denied : []) {
    if (denial === null || typeof denial !== 'object' || typeof denial.path !== 'string') continue
    const absolute = normalizePath(denial.path, cwd) ?? denial.path
    const row = ensureRow(rows, absolute, displayPath(absolute, cwd))
    row.blocked = true
    addOp(row, 'read')
  }

  const files = [...rows.values()].map(row => {
    const key = pathKey(row.path)
    const capture = record?.captures instanceof Map ? record.captures.get(key) : undefined
    if (capture !== undefined && capture.kind === 'text') {
      if (capture.before === null && capture.afterExists !== false) row.hint = 'add'
      else if (capture.afterExists === false) row.hint = 'delete'
    }
    const self = record?.selfDiffs instanceof Map ? record.selfDiffs.get(key) : undefined
    if (self !== undefined && row.index === undefined) {
      row.index = self.index
      row.added = Number.isSafeInteger(self.added) ? self.added : 0
      row.deleted = Number.isSafeInteger(self.deleted) ? self.deleted : 0
      row.selfDiff = true
    }
    const mark = markOf(row)
    return {
      path: row.path,
      display: row.display,
      mark,
      ops: row.ops,
      read: row.read,
      changed: row.changed,
      blocked: row.blocked,
      failed: row.failed,
      added: row.added,
      deleted: row.deleted,
      index: row.index,
      selfDiff: row.selfDiff === true ? true : undefined,
      binary: row.binary === true ? true : undefined,
      oversized: row.oversized === true ? true : undefined,
    }
  })
  files.sort((left, right) => {
    const byMark = (MARK_ORDER[left.mark] ?? 9) - (MARK_ORDER[right.mark] ?? 9)
    if (byMark !== 0) return byMark
    return left.display.localeCompare(right.display)
  })
  const changedCount = files.filter(file => file.changed).length
  const readCount = files.filter(file => file.read && !file.changed).length
  const blockedCount = files.filter(file => file.blocked).length
  return { files, changedCount, readCount, blockedCount }
}

/**
 * List summary changed paths that were not captured for a possible revert.
 * @param files - merged rows.
 * @param capturedKeys - Set of `pathKey` values that have a capture entry.
 * @returns `{ path, display, reason }` entries.
 */
export function nonRevertibleOf(files, capturedKeys) {
  const out = []
  for (const file of files) {
    if (!file.changed) continue
    if (capturedKeys.has(pathKey(file.path))) continue
    let reason = 'shell-or-external'
    if (file.binary === true) reason = 'binary'
    else if (file.oversized === true) reason = 'oversized'
    out.push({ path: file.path, display: file.display, reason })
  }
  return out
}

/** Whether any protected rule overlaps a merged row (used by revert safety). */
export function rowIsProtected(file, compiledRules) {
  for (const rule of compiledRules) {
    if (isInside(rule.path, file.path)) return rule
  }
  return undefined
}
