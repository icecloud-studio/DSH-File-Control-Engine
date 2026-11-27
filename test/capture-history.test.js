import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { compileRules } from '../src/host/rules.js'
import { createCapture } from '../src/host/capture.js'
import { isInside as inside } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'

test('a persisted payload builds a review and reverts after a restart', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const files = new Map([[file, { content: 'AFTER', version: 'v2' }]])
  const fs = {
    async resolve(path) { return { targetKey: path, displayPath: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.content.length }
    },
    async writeText(target, content, options) {
      const entry = files.get(target.targetKey)
      if (options?.kind === 'replaceIfVersion' && entry?.version !== options.version) throw new Error('version')
      files.set(target.targetKey, { content, version: 'v3' })
      return { version: 'v3' }
    },
    async deleteFile() {},
    contains(parent, child) { return inside(parent.targetKey, child.targetKey) },
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    sessionId: 's1',
    turn: 1,
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true, mark: 'M' }],
    review: {
      status: 'pending',
      captures: [{
        path: file,
        display: 'a.ts',
        kind: 'text',
        before: 'BEFORE',
        beforeVersion: 'v1',
        afterExists: true,
        afterVersion: 'v2',
      }],
    },
  }
  const review = await capture.buildReviewFromPayload(payload)
  assert.equal(review.available, true)
  assert.equal(review.fromHistory, true)
  assert.equal(review.plan.length, 1)
  assert.equal(review.plan[0].action, 'restore')
  const outcome = await capture.revertFromPayload(payload)
  assert.equal(outcome.code, 'OK')
  assert.equal(outcome.status, 'reverted')
  assert.equal(files.get(file).content, 'BEFORE')
})

test('a reverted payload with stale pending decisions is reconciled', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const ctx = {
    logger: { warn() {} },
    fs: { async resolve(path) { return { targetKey: path } }, async stat() { return undefined }, async writeText() {}, async deleteFile() {} },
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    sessionId: 's1',
    turn: 1,
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true }],
    review: {
      status: 'reverted',
      captures: [{ path: file, display: 'a.ts', kind: 'text', before: 'OLD' }],
      decisions: [{ path: file, status: 'pending' }],
    },
  }
  const review = await capture.buildReviewFromPayload(payload)
  assert.equal(review.status, 'reverted')
  assert.equal(review.available, false)
  assert.equal(review.fileDecisions[0].decision, 'reverted')
  assert.equal(payload.review.decisions[0].status, 'reverted')
})

test('a persisted revert passes the payload workspace to the sandbox fence', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const files = new Map([[file, { content: 'AFTER', version: 'v2' }]])
  let seenPolicy
  const fs = {
    async resolve(path) { return { targetKey: path, displayPath: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.content.length }
    },
    async writeText(target, content, options, signal, policy) {
      seenPolicy = policy
      if (policy === undefined || policy.workspaceRoot !== root) throw new Error('FS_SANDBOX_DENIED')
      const entry = files.get(target.targetKey)
      if (options?.kind === 'replaceIfVersion' && entry?.version !== options.version) throw new Error('version')
      files.set(target.targetKey, { content, version: 'v3' })
      return { version: 'v3' }
    },
    async deleteFile() {},
    contains() { return false },
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
    // A deployment fallback that is NOT the reviewed workspace: the review
    // must override it with the payload's cwd, or every write is fenced out.
    get: name => (name === 'sandboxPolicy'
      ? { resolve: () => ({ mode: 'workspace-write', workspaceRoot: `${root}-fallback` }) }
      : undefined),
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    sessionId: 's1',
    turn: 1,
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true, mark: 'M' }],
    review: {
      status: 'pending',
      captures: [{
        path: file,
        display: 'a.ts',
        kind: 'text',
        before: 'BEFORE',
        beforeVersion: 'v1',
        afterExists: true,
        afterVersion: 'v2',
      }],
    },
  }
  const outcome = await capture.revertFromPayload(payload)
  assert.equal(outcome.code, 'OK')
  assert.equal(outcome.status, 'reverted')
  assert.equal(files.get(file).content, 'BEFORE')
  assert.equal(seenPolicy?.workspaceRoot, root)
  assert.equal(seenPolicy?.mode, 'workspace-write')
})

test('a transient ReplaceFileW failure is retried automatically', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const initialVersion = '1:2:100:1000:2000'
  let version = initialVersion
  let attempts = 0
  const files = new Map([[file, { content: 'AFTER', version }]])
  const fs = {
    async resolve(path) { return { targetKey: path, displayPath: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.content.length }
    },
    async writeText(target, content, options) {
      attempts += 1
      const entry = files.get(target.targetKey)
      if (options?.kind === 'replaceIfVersion' && entry?.version !== options.version) throw new Error('version')
      if (attempts === 1) {
        // ReplaceFileW can fail after bumping ctime without changing content.
        version = '1:2:100:1000:3000'
        files.set(target.targetKey, { ...entry, version })
        const error = new Error('ReplaceFileW EIO (Win32 1175)')
        error.code = 'FS_IO_ERROR'
        throw error
      }
      files.set(target.targetKey, { content, version: '1:2:99:1001:4000' })
      return { version: '1:2:99:1001:4000' }
    },
    async deleteFile() {},
    contains() { return false },
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    sessionId: 's1',
    turn: 1,
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true, mark: 'M' }],
    review: {
      status: 'pending',
      captures: [{
        path: file,
        display: 'a.ts',
        kind: 'text',
        before: 'BEFORE',
        beforeVersion: initialVersion,
        afterExists: true,
        afterVersion: initialVersion,
      }],
    },
  }
  const outcome = await capture.revertFromPayload(payload)
  assert.equal(outcome.code, 'OK')
  assert.equal(outcome.status, 'reverted')
  assert.equal(files.get(file).content, 'BEFORE')
  assert.equal(attempts, 2)
})

test('a failed persisted revert can be retried', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const files = new Map([[file, { content: 'AFTER', version: 'v2' }]])
  let attempts = 0
  const fs = {
    async resolve(path) { return { targetKey: path, displayPath: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.content.length }
    },
    async writeText(target, content, options) {
      attempts += 1
      if (attempts === 1) throw new Error('transient failure')
      files.set(target.targetKey, { content, version: 'v3' })
      return { version: 'v3' }
    },
    async deleteFile() {},
    contains() { return false },
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
    get: () => undefined,
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    sessionId: 's1',
    turn: 1,
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true, mark: 'M' }],
    review: {
      status: 'pending',
      captures: [{
        path: file,
        display: 'a.ts',
        kind: 'text',
        before: 'BEFORE',
        beforeVersion: 'v1',
        afterExists: true,
        afterVersion: 'v2',
      }],
    },
  }
  const first = await capture.revertFromPayload(payload)
  assert.equal(first.code, 'OK')
  assert.equal(first.status, 'partial')
  assert.equal(payload.review.decisions[0].status, 'failed')
  const retryReview = await capture.buildReviewFromPayload(payload)
  assert.equal(retryReview.available, true)
  assert.equal(retryReview.status, 'pending')
  const second = await capture.revertFromPayload(payload)
  assert.equal(second.code, 'OK')
  assert.equal(second.status, 'reverted')
  assert.equal(files.get(file).content, 'BEFORE')
  assert.equal(attempts, 2)
})

test('a persisted payload without before-images offers keep but no revert', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const ctx = {
    logger: { warn() {} },
    fs: {
      async resolve(path) { return { targetKey: path } },
      async stat() { return undefined },
      async writeText() { throw new Error('must not write') },
      async deleteFile() {},
    },
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { get: () => ({ status: 'idle' }) },
  }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true }],
    review: { status: 'pending', captures: [] },
  }
  const review = await capture.buildReviewFromPayload(payload)
  assert.equal(review.available, false)
  assert.equal(review.keepAvailable, true)
  assert.equal(review.reason, 'nothing-captured')
  const outcome = await capture.revertFromPayload(payload)
  assert.equal(outcome.code, 'REVIEW_UNAVAILABLE')
  assert.equal(capture.keepFromPayload(payload), 'kept')
})

test('a persisted payload with changed files refuses a revert', async () => {
  const state = { config: normalizeConfig({ history: { mode: 'full' } }), compiledRules: compileRules([]) }
  const file = `${root}${process.platform === 'win32' ? '\\' : '/'}a.ts`
  const files = new Map([[file, { content: 'CHANGED AFTER TURN', version: 'v9' }]])
  const fs = {
    async resolve(path) { return { targetKey: path, displayPath: path } },
    async stat(target) {
      const entry = files.get(target.targetKey)
      return entry === undefined ? undefined : { type: 'file', version: entry.version, size: entry.content.length }
    },
    async writeText() { throw new Error('must not write') },
    async deleteFile() {},
    contains() { return false },
  }
  const ctx = { logger: { warn() {} }, fs, workingDirectory: { get: () => root }, sessions: { get: () => undefined }, agents: { get: () => ({ status: 'idle' }) } }
  const capture = createCapture(ctx, state, { turn: () => undefined, latestEnded: () => undefined, addCapture: () => false })
  const payload = {
    cwd: root,
    files: [{ path: file, display: 'a.ts', changed: true }],
    review: { status: 'pending', captures: [{ path: file, display: 'a.ts', kind: 'text', before: 'BEFORE', beforeVersion: 'v1', afterExists: true, afterVersion: 'v2' }] },
  }
  const review = await capture.buildReviewFromPayload(payload)
  assert.equal(review.available, true)
  assert.equal(review.conflicts.length, 1)
  const outcome = await capture.revertFromPayload(payload)
  assert.equal(outcome.code, 'REVERT_CONFLICT')
})
