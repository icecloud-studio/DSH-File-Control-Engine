import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { compileRules } from '../src/host/rules.js'
import { createCapture } from '../src/host/capture.js'
import { pathKey } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const abs = name => `${root}${process.platform === 'win32' ? '\\' : '/'}${name}`

test('per-file keep and revert update decisions and only touch the chosen file', async () => {
  const state = { config: normalizeConfig({ review: { selfDiff: false } }), compiledRules: compileRules([]) }
  const files = new Map([
    [abs('a.ts'), { content: 'new-a\n', version: 'v2' }],
    [abs('b.ts'), { content: 'new-b\n', version: 'v2' }],
  ])
  const fs = {
    async resolve(path) { return { targetKey: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', size: entry.content.length, version: entry.version }
    },
    async readText(target) { return files.get(target.targetKey)?.content },
    async writeText(target, content, options) {
      const entry = files.get(target.targetKey)
      if (options?.kind === 'replaceIfVersion' && entry?.version !== options.version) throw new Error('version')
      files.set(target.targetKey, { content, version: 'v3' })
      return { version: 'v3' }
    },
    async deleteFile() {},
  }
  const captures = new Map([
    [pathKey(abs('a.ts')), { path: abs('a.ts'), display: 'a.ts', kind: 'text', before: 'old-a\n', beforeVersion: 'v1', afterExists: true, afterVersion: 'v2' }],
    [pathKey(abs('b.ts')), { path: abs('b.ts'), display: 'b.ts', kind: 'text', before: 'old-b\n', beforeVersion: 'v1', afterExists: true, afterVersion: 'v2' }],
  ])
  const record = {
    turn: 1, ended: true, changesSeq: 1,
    reads: [], writes: [
      { path: abs('a.ts'), via: 'edit', seq: 1, ok: true },
      { path: abs('b.ts'), via: 'edit', seq: 2, ok: true },
    ], deletes: [], searches: [], shell: [], others: [], denied: [], selfDiffs: new Map(),
    captures, review: { status: 'pending', frozen: null, decisions: new Map() },
  }
  const ledger = {
    turn: () => record,
    addCapture: () => false,
    turns: () => [record],
    latest: () => record,
    latestEnded: () => record,
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => ({ id: 's1', header: { cwd: root } }) },
    agents: { turnBoundaryOf: () => ({ lastTurn: 1 }), get: () => ({ status: 'idle' }) },
    get: () => undefined,
    effect() {},
    on() { return () => {} },
  }
  const capture = createCapture(ctx, state, ledger)
  const merged = {
    files: [
      { path: abs('a.ts'), display: 'a.ts', changed: true, blocked: false, index: 0 },
      { path: abs('b.ts'), display: 'b.ts', changed: true, blocked: false, index: 1 },
    ],
  }
  const review = await capture.buildReview('s1', 1, merged.files)
  assert.equal(review.available, true)
  assert.equal(review.fileActionsAvailable, true)
  const kept = await capture.fileAction('s1', 1, abs('a.ts'), 'keep', merged.files)
  assert.equal(kept.code, 'OK')
  assert.equal(kept.status, 'pending')
  assert.equal(files.get(abs('a.ts')).content, 'new-a\n')
  const reverted = await capture.fileAction('s1', 1, abs('b.ts'), 'revert', merged.files)
  assert.equal(reverted.code, 'OK')
  assert.equal(reverted.status, 'partial')
  assert.equal(files.get(abs('b.ts')).content, 'old-b\n')
  assert.equal(files.get(abs('a.ts')).content, 'new-a\n')
  assert.equal(record.review.decisions.get(pathKey(abs('a.ts'))), 'kept')
  assert.equal(record.review.decisions.get(pathKey(abs('b.ts'))), 'reverted')
})

test('per-file revert refuses a changed file without a before-image', async () => {
  const state = { config: normalizeConfig({ review: { selfDiff: false } }), compiledRules: compileRules([]) }
  const record = {
    turn: 1, ended: true, changesSeq: 1, reads: [], writes: [], deletes: [], searches: [], shell: [], others: [], denied: [], selfDiffs: new Map(),
    captures: new Map(), review: { status: 'pending', frozen: null, decisions: new Map() },
  }
  const ledger = { turn: () => record, turns: () => [record], latestEnded: () => record, addCapture: () => false }
  const ctx = {
    logger: { warn() {} },
    fs: { async resolve(path) { return { targetKey: path } }, async stat() { return undefined }, async writeText() { throw new Error('must not write') }, async deleteFile() {} },
    workingDirectory: { get: () => root },
    sessions: { get: () => ({ id: 's1', header: { cwd: root } }) },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
    effect() {},
    on() { return () => {} },
  }
  const capture = createCapture(ctx, state, ledger)
  const files = [{ path: abs('shell.ts'), display: 'shell.ts', changed: true }]
  const outcome = await capture.fileAction('s1', 1, abs('shell.ts'), 'revert', files)
  assert.equal(outcome.code, 'NOT_REVERTIBLE')
})

test('a file created and deleted in the same turn is not revertible', async () => {
  const state = { config: normalizeConfig({ review: { selfDiff: false } }), compiledRules: compileRules([]) }
  const file = abs('tmp-check-patch.mjs')
  const record = {
    turn: 1, ended: true, changesSeq: 1, reads: [], writes: [], deletes: [], searches: [], shell: [], others: [], denied: [], selfDiffs: new Map(),
    captures: new Map([[
      pathKey(file),
      { path: file, display: 'tmp-check-patch.mjs', kind: 'text', before: null, beforeVersion: undefined, afterExists: false },
    ]]),
    review: { status: 'pending', frozen: null, decisions: new Map() },
  }
  const ledger = { turn: () => record, turns: () => [record], latestEnded: () => record, addCapture: () => false }
  const ctx = {
    logger: { warn() {} },
    fs: { async resolve(path) { return { targetKey: path } }, async stat() { return undefined }, async writeText() { throw new Error('must not write') }, async deleteFile() {} },
    workingDirectory: { get: () => root },
    sessions: { get: () => ({ id: 's1', header: { cwd: root } }) },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
    effect() {},
    on() { return () => {} },
  }
  const capture = createCapture(ctx, state, ledger)
  const files = [{ path: file, display: 'tmp-check-patch.mjs', changed: true }]
  const review = await capture.buildReview('s1', 1, files)
  assert.equal(review.fileDecisions[0].revertible, false)
  assert.equal(review.fileDecisions[0].reason, 'created-then-deleted')
  assert.equal(review.available, false)
  const outcome = await capture.fileAction('s1', 1, file, 'revert', files)
  assert.equal(outcome.code, 'NOT_REVERTIBLE')
  assert.equal(outcome.reason, 'created-then-deleted')
})

test('a turn without before-images offers keep but no revert', async () => {
  const state = { config: normalizeConfig({ review: { selfDiff: false } }), compiledRules: compileRules([]) }
  const record = {
    turn: 1, ended: true, changesSeq: 1, reads: [], writes: [], deletes: [], searches: [], shell: [], others: [], denied: [], selfDiffs: new Map(),
    captures: new Map(), review: { status: 'pending', frozen: null, decisions: new Map() },
  }
  const ledger = { turn: () => record, turns: () => [record], latestEnded: () => record, addCapture: () => false }
  const ctx = {
    logger: { warn() {} },
    fs: { async resolve(path) { return { targetKey: path } }, async stat() { return undefined }, async writeText() { throw new Error('must not write') }, async deleteFile() {} },
    workingDirectory: { get: () => root },
    sessions: { get: () => ({ id: 's1', header: { cwd: root } }) },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
    effect() {},
    on() { return () => {} },
  }
  const capture = createCapture(ctx, state, ledger)
  const files = [{ path: abs('shell.ts'), display: 'shell.ts', changed: true }]
  const review = await capture.buildReview('s1', 1, files)
  assert.equal(review.available, false)
  assert.equal(review.keepAvailable, true)
  assert.equal(review.fileActionsAvailable, true)
  assert.equal(review.capturedCount, 0)
  assert.equal(review.reason, 'nothing-captured')
  const reverted = await capture.revert('s1', 1)
  assert.equal(reverted.code, 'REVIEW_UNAVAILABLE')
  assert.equal(await capture.keep('s1', 1, files), 'kept')
})

test('per-file actions work on a persisted payload after restart', async () => {
  const state = { config: normalizeConfig({ review: { selfDiff: false } }), compiledRules: compileRules([]) }
  const file = abs('a.ts')
  const files = new Map([[file, { content: 'new-a\n', version: 'v2' }]])
  const fs = {
    async resolve(path) { return { targetKey: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', size: entry.content.length, version: entry.version }
    },
    async writeText(target, content, options) {
      const entry = files.get(target.targetKey)
      if (options?.kind === 'replaceIfVersion' && entry?.version !== options.version) throw new Error('version')
      files.set(target.targetKey, { content, version: 'v3' })
      return { version: 'v3' }
    },
    async deleteFile() {},
  }
  const ctx = {
    logger: { warn() {} }, fs, workingDirectory: { get: () => root },
    sessions: { get: () => undefined }, agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined, effect() {}, on() { return () => {} },
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, turns: () => [], latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true, index: 0 }],
    review: {
      status: 'pending',
      captures: [{ path: file, display: 'a.ts', kind: 'text', before: 'old-a\n', beforeVersion: 'v1', afterExists: true, afterVersion: 'v2' }],
      decisions: [],
    },
  }
  const outcome = await capture.fileActionFromPayload(payload, file, 'revert')
  assert.equal(outcome.code, 'OK')
  assert.equal(outcome.status, 'reverted')
  assert.equal(files.get(file).content, 'old-a\n')
  assert.equal(payload.review.decisions[0].status, 'reverted')
})
