import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeTurn, nonRevertibleOf, rowIsProtected } from '../src/host/merge.js'
import { compileRules } from '../src/host/rules.js'
import { pathKey } from '../src/host/util.js'

const base = process.platform === 'win32' ? 'C:\\work' : '/work'
const join = name => (process.platform === 'win32' ? `${base}\\${name}` : `${base}/${name}`)

function record(overrides = {}) {
  return {
    reads: [{ path: 'a.ts', via: 'read', seq: 1, ok: true }],
    writes: [{ path: 'b.ts', via: 'edit', seq: 2, ok: true }],
    deletes: [{ path: 'c.ts', via: 'apply_patch delete', seq: 3, ok: true }],
    searches: [],
    shell: [],
    others: [],
    denied: [{ path: join('secret.txt'), display: 'secret.txt', rule: join('secret'), seq: 4 }],
    ...overrides,
  }
}

test('mergeTurn unions the summary with tool activity', () => {
  const summary = {
    turn: 1,
    cwd: base,
    total: 2,
    added: 2,
    deleted: 6,
    files: [
      { path: 'b.ts', display: 'b.ts', added: 2, deleted: 1 },
      { path: 'c.ts', display: 'c.ts', added: 0, deleted: 5 },
    ],
  }
  const merged = mergeTurn(record(), summary, base)
  const byName = new Map(merged.files.map(file => [file.display, file]))
  assert.equal(byName.get('a.ts').mark, 'R')
  assert.equal(byName.get('b.ts').mark, 'M')
  assert.equal(byName.get('c.ts').mark, 'D')
  assert.equal(byName.get('secret.txt').mark, 'B')
  assert.equal(merged.changedCount, 2)
  assert.equal(merged.readCount, 1)
  assert.equal(merged.blockedCount, 1)
})

test('mergeTurn degrades to tool rows without a summary', () => {
  const merged = mergeTurn(record(), null, base)
  const byName = new Map(merged.files.map(file => [file.display, file]))
  assert.equal(byName.get('a.ts').mark, 'R')
  assert.equal(byName.get('b.ts').changed, true)
  assert.equal(byName.get('c.ts').mark, 'D')
})

test('mergeTurn keeps a denied write as a failed attempt, not a change', () => {
  const denied = record({
    reads: [],
    writes: [{ path: 'never.ts', via: 'write', seq: 1, ok: false }],
    deletes: [],
    denied: [{ path: join('never.ts'), display: 'never.ts', rule: join('secret'), seq: 2 }],
    captures: new Map(),
  })
  const merged = mergeTurn(denied, null, base)
  const row = merged.files.find(file => file.display === 'never.ts')
  assert.equal(row.changed, false)
  assert.equal(row.failed, true)
  assert.equal(row.blocked, true)
  assert.equal(row.mark, 'B')
})

test('mergeTurn uses captured before/after states to refine add and delete marks', () => {
  const withCapture = record({
    reads: [],
    writes: [{ path: 'new.ts', via: 'write', seq: 1, ok: true }],
    deletes: [{ path: 'gone.ts', via: 'apply_patch delete', seq: 2, ok: true }],
    denied: [],
    captures: new Map([
      [pathKey(join('new.ts')), { path: join('new.ts'), kind: 'text', before: null, afterExists: true }],
      [pathKey(join('gone.ts')), { path: join('gone.ts'), kind: 'text', before: 'x', afterExists: false }],
    ]),
  })
  const merged = mergeTurn(withCapture, null, base)
  const byName = new Map(merged.files.map(file => [file.display, file]))
  assert.equal(byName.get('new.ts').mark, 'A')
  assert.equal(byName.get('gone.ts').mark, 'D')
})

test('nonRevertibleOf lists summary changes without a capture', () => {
  const files = [
    { path: join('a.ts'), display: 'a.ts', changed: true },
    { path: join('b.ts'), display: 'b.ts', changed: true, binary: true },
    { path: join('c.ts'), display: 'c.ts', changed: false },
  ]
  const entries = nonRevertibleOf(files, new Set([pathKey(join('a.ts'))]))
  assert.deepEqual(entries.map(entry => [entry.display, entry.reason]), [['b.ts', 'binary']])
})

test('rowIsProtected matches a protected directory', () => {
  const compiled = compileRules([{ path: join('secret'), note: '' }])
  assert.notEqual(rowIsProtected({ path: join('secret').concat(process.platform === 'win32' ? '\\a' : '/a') }, compiled), undefined)
  assert.equal(rowIsProtected({ path: join('other.ts') }, compiled), undefined)
})
