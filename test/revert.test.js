import assert from 'node:assert/strict'
import test from 'node:test'
import { planRevert, summarizeCaptures, versionSnapshotMatches } from '../src/host/revert.js'
import { pathKey } from '../src/host/util.js'

function capture(path, before, afterExists, afterVersion, kind = 'text') {
  return { path, display: path, before, afterExists, afterVersion, kind }
}

function currentMap(entries) {
  return new Map(entries.map(entry => [pathKey(entry.path), { exists: entry.exists, version: entry.version }]))
}

test('planRevert restores, deletes, recreates and conflicts per file', () => {
  const captures = new Map([
    [pathKey('p1'), capture('p1', 'old', true, 'v1')],
    [pathKey('p2'), capture('p2', null, true, 'v2')],
    [pathKey('p3'), capture('p3', 'old', false, undefined)],
    [pathKey('p4'), capture('p4', 'old', true, 'v4')],
  ])
  const current = currentMap([
    { path: 'p1', exists: true, version: 'v1' },
    { path: 'p2', exists: true, version: 'v2' },
    { path: 'p3', exists: false },
    { path: 'p4', exists: true, version: 'v9' },
  ])
  const plan = planRevert(captures, current)
  assert.deepEqual(plan.plan.map(item => [item.path, item.action, item.expected]), [
    ['p1', 'restore', 'replace'],
    ['p2', 'delete', 'replace'],
    ['p3', 'restore', 'create'],
  ])
  assert.deepEqual(plan.conflicts.map(item => [item.path, item.reason]), [['p4', 'changed-after-turn']])
})

test('versionSnapshotMatches ignores a ctime-only change', () => {
  const before = '1:2:100:1000:2000'
  assert.equal(versionSnapshotMatches(before, '1:2:100:1000:3000'), true)
  assert.equal(versionSnapshotMatches(before, '1:2:100:1001:3000'), false)
  assert.equal(versionSnapshotMatches(before, '1:2:101:1000:3000'), false)
  assert.equal(versionSnapshotMatches(before, '1:2:100:1000:2000'), true)
  assert.equal(versionSnapshotMatches('v1', 'v2'), false)
})

test('planRevert accepts a metadata-only ctime change', () => {
  const afterVersion = '1:2:100:1000:2000'
  const captures = new Map([[pathKey('p'), capture('p', 'old', true, afterVersion)]])
  const plan = planRevert(captures, currentMap([{ path: 'p', exists: true, version: '1:2:100:1000:3000' }]))
  assert.equal(plan.conflicts.length, 0)
  assert.equal(plan.plan.length, 1)
  assert.equal(plan.plan[0].version, '1:2:100:1000:3000')
})

test('planRevert refuses a file recreated after a turn-end delete', () => {
  const captures = new Map([[pathKey('p'), capture('p', 'old', false, undefined)]])
  const current = currentMap([{ path: 'p', exists: true, version: 'v1' }])
  const plan = planRevert(captures, current)
  assert.equal(plan.plan.length, 0)
  assert.equal(plan.conflicts[0].reason, 'recreated-after-turn')
})

test('planRevert skips created-then-deleted and non-text captures', () => {
  const captures = new Map([
    [pathKey('p1'), capture('p1', null, false, undefined)],
    [pathKey('p2'), { path: 'p2', display: 'p2', before: null, kind: 'skip-binary' }],
  ])
  const plan = planRevert(captures, currentMap([{ path: 'p1', exists: false }]))
  assert.equal(plan.plan.length, 0)
  assert.deepEqual(plan.skipped.map(item => item.reason).sort(), ['created-then-deleted', 'skip-binary'])
})

test('planRevert treats an unfrozen capture as a conflict', () => {
  const captures = new Map([[pathKey('p'), { path: 'p', display: 'p', before: 'old', kind: 'text' }]])
  const plan = planRevert(captures, currentMap([{ path: 'p', exists: true, version: 'v1' }]))
  assert.equal(plan.conflicts[0].reason, 'unknown-after-state')
})

test('summarizeCaptures counts text entries', () => {
  const captures = new Map([
    [pathKey('a'), capture('a', 'x', true, 'v1')],
    [pathKey('b'), { path: 'b', display: 'b', before: null, kind: 'skip-large' }],
  ])
  const summary = summarizeCaptures(captures)
  assert.equal(summary.text, 1)
  assert.equal(summary.skipped.length, 1)
})
