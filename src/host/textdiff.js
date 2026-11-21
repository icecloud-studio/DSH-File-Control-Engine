/**
 * Small self-contained text diff for files the workspace comparison did not
 * record (net-zero edits, ignored files, or non-git callers). It intentionally
 * uses one prefix/suffix hunk instead of a minimal Myers diff: cost is linear,
 * bounded by the caller's line cap, and the panel only needs to show the
 * changed span.
 */

/** Split normalized text into lines without a trailing empty sentinel. */
export function splitLines(text) {
  if (typeof text !== 'string' || text.length === 0) return []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** A unified-style hunk for one contiguous changed span. */
function hunkOf(prefix, oldMiddle, newMiddle) {
  const oldStart = oldMiddle.length === 0 ? prefix : prefix + 1
  const newStart = newMiddle.length === 0 ? prefix : prefix + 1
  const lines = []
  for (const line of oldMiddle) lines.push(`-${line}`)
  for (const line of newMiddle) lines.push(`+${line}`)
  return {
    oldStart: Math.max(0, oldStart),
    oldLines: oldMiddle.length,
    newStart: Math.max(0, newStart),
    newLines: newMiddle.length,
    lines,
  }
}

/**
 * Build a diff between two text snapshots.
 * @param before - text before the turn, or null when the file did not exist.
 * @param after - text after the turn, or null when the file is absent.
 * @param options - path/display and maximum line count.
 * @returns a WorkspaceFileDiff-shaped object, or undefined when unchanged,
 * binary-ish, empty, or over the line cap.
 */
export function diffText(before, after, options = {}) {
  const maxLines = Number.isSafeInteger(options.maxLines) && options.maxLines > 0 ? options.maxLines : 4000
  const oldLines = splitLines(before)
  const newLines = splitLines(after)
  if (oldLines.length > maxLines || newLines.length > maxLines) return undefined
  if (oldLines.length === 0 && newLines.length === 0) return undefined
  let prefix = 0
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) prefix += 1
  let suffix = 0
  while (
    suffix < oldLines.length - prefix
    && suffix < newLines.length - prefix
    && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) suffix += 1
  const oldMiddle = oldLines.slice(prefix, oldLines.length - suffix)
  const newMiddle = newLines.slice(prefix, newLines.length - suffix)
  if (oldMiddle.length === 0 && newMiddle.length === 0) return undefined
  const hunk = hunkOf(prefix, oldMiddle, newMiddle)
  return {
    kind: 'text',
    path: options.path,
    display: options.display,
    before: true,
    after: true,
    coarse: true,
    hunks: [hunk],
  }
}
