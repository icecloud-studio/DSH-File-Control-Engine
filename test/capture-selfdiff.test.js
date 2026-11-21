import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { compileRules } from '../src/host/rules.js'
import { createCapture } from '../src/host/capture.js'
import { mergeTurn } from '../src/host/merge.js'
import { pathKey } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`

test('a captured file absent from the workspace summary gets a self diff and index', async () => {
  const state = {
    config: normalizeConfig({ review: { selfDiff: true, maxSelfDiffLines: 100 }, history: { mode: 'off' } }),
    compiledRules: compileRules([]),
  }
  const record = {
    turn: 1,
    ended: true,
    changesSeq: 10,
    reads: [],
    writes: [{ path: file, via: 'edit', seq: 1, ok: true }],
    deletes: [],
    searches: [],
    shell: [],
    others: [],
    denied: [],
    captures: new Map([[pathKey(file), {
      path: file, display: 'a.ts', kind: 'text', before: 'old\n', beforeVersion: 'v1',
    }]]),
    selfDiffs: new Map(),
    review: { status: 'pending', frozen: null },
  }
  const files = new Map([[file, { content: 'new\n', version: 'v2', size: 4 }]])
  const fs = {
    async resolve(path) { return { targetKey: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.size }
    },
    async readText(target) { return files.get(target.targetKey)?.content },
    async writeText() {},
    async deleteFile() {},
  }
  const summary = { turn: 1, files: [{ path: 'other.ts', display: 'other.ts', added: 1, deleted: 0 }] }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
    get(name) { return name === 'workspaceChanges' ? { summary: () => summary } : undefined },
    effect() {},
    on() { return () => {} },
  }
  const ledger = {
    turn: () => record,
    addCapture: () => false,
    turns: () => [record],
    latest: () => record,
  }
  const capture = createCapture(ctx, state, ledger)
  capture.onTurnEnd({ id: 's1', header: { cwd: root } }, record)
  await record.review.frozen
  assert.equal(record.selfDiffs.size, 1)
  const entry = record.selfDiffs.get(pathKey(file))
  assert.equal(entry.index, 1)
  assert.deepEqual(entry.diff.hunks[0].lines, ['-old', '+new'])
  const merged = mergeTurn(record, summary, root)
  const row = merged.files.find(item => item.path === file)
  assert.equal(row.index, 1)
  assert.equal(row.selfDiff, true)
  assert.equal(row.added, 1)
  assert.equal(row.deleted, 1)
})
