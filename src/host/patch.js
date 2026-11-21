/**
 * Parse the model-facing `apply_patch` payload into the paths it touches.
 * Pure and conservative: only the well-known `***` header lines are read.
 */

const HEADER = /^\*\*\* (Add|Update|Delete) File: (.+)$/
const MOVE = /^\*\*\* Move to: (.+)$/
const END = /^\*\*\* End Patch\s*$/

/**
 * Extract write and delete targets from patch text.
 * An `Update File` followed by `Move to` is a move: source is deleted, target written.
 * @param input - raw patch text.
 * @returns `{ writes, deletes }` arrays of path strings (raw, unresolved).
 */
export function pathsFromPatch(input) {
  const writes = []
  const deletes = []
  const adds = []
  if (typeof input !== 'string' || input.length === 0) return { writes, deletes, adds }
  let current = undefined
  let currentOp = undefined
  let moved = false
  const flush = () => {
    if (current !== undefined) {
      if (currentOp === 'Delete') deletes.push(current)
      else if (currentOp === 'Add' || currentOp === 'Update') writes.push(current)
      if (currentOp === 'Add') adds.push(current)
      if (moved) deletes.push(current)
    }
    current = undefined
    currentOp = undefined
    moved = false
  }
  for (const line of input.split(/\r?\n/)) {
    if (END.test(line)) {
      flush()
      break
    }
    const header = HEADER.exec(line)
    if (header !== null) {
      flush()
      currentOp = header[1]
      current = header[2].trim()
      continue
    }
    const move = MOVE.exec(line)
    if (move !== null && current !== undefined) {
      moved = true
      writes.push(move[1].trim())
    }
  }
  flush()
  return { writes, deletes, adds }
}
