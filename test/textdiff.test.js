import assert from 'node:assert/strict'
import test from 'node:test'
import { diffText, splitLines } from '../src/host/textdiff.js'

test('coarse self diff keeps common prefix/suffix and marks the changed span', () => {
  const diff = diffText('a\nb\nc\nd\n', 'a\nB\nc\nd\n', { path: 'x', display: 'x', maxLines: 100 })
  assert.equal(diff.hunks.length, 1)
  assert.deepEqual(diff.hunks[0].lines, ['-b', '+B'])
  assert.equal(diff.hunks[0].oldStart, 2)
  assert.equal(diff.hunks[0].newStart, 2)
  assert.equal(diff.hunks[0].oldLines, 1)
  assert.equal(diff.hunks[0].newLines, 1)
})

test('creation and deletion produce one-sided hunks', () => {
  const created = diffText(null, 'one\ntwo\n', { path: 'n', display: 'n', maxLines: 100 })
  assert.deepEqual(created.hunks[0].lines, ['+one', '+two'])
  assert.equal(created.hunks[0].oldLines, 0)
  const deleted = diffText('one\ntwo\n', null, { path: 'd', display: 'd', maxLines: 100 })
  assert.deepEqual(deleted.hunks[0].lines, ['-one', '-two'])
  assert.equal(deleted.hunks[0].newLines, 0)
})

test('unchanged or over-limit text has no self diff', () => {
  assert.equal(diffText('same\n', 'same\n', { maxLines: 100 }), undefined)
  assert.equal(diffText('a\nb\n', 'a\nc\n', { maxLines: 1 }), undefined)
})

test('splitLines normalizes CRLF and drops the trailing sentinel', () => {
  assert.deepEqual(splitLines('a\r\nb\r\n'), ['a', 'b'])
  assert.deepEqual(splitLines(''), [])
})
