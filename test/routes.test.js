import assert from 'node:assert/strict'
import { sep } from 'node:path'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { registerRoutes } from '../src/host/routes.js'
import { compileRules } from '../src/host/rules.js'
import { pathKey } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const join = name => `${root}${sep}${name}`

/** One fake turn record with every bucket filled. */
function makeRecord() {
  return {
    turn: 1,
    startedAt: 1,
    ended: true,
    reads: [{ path: 'a.ts', via: 'read', seq: 2, ok: true }],
    writes: [{ path: 'b.ts', via: 'edit', seq: 3, ok: true }],
    deletes: [],
    searches: [{ tool: 'grep', pattern: 'TODO', path: 'src', seq: 4, ok: true }],
    shell: [{ command: 'Get-Location', workdir: undefined, seq: 5, ok: true }],
    denied: [{ tool: 'read', path: join('secret'), display: 'secret/s.txt', rule: join('secret'), seq: 6 }],
    others: [],
    changesSeq: 10,
    truncated: false,
    captures: new Map(),
    selfDiffs: new Map(),
    review: { status: 'none', frozen: null },
  }
}

/** Build a fake Host context, ledger, capture controller, and route table. */
function makeHarness(options = {}) {
  const state = { config: normalizeConfig({}), compiledRules: compileRules([]) }
  const record = makeRecord()
  const routes = new Map()
  const session = Object.hasOwn(options, 'session') ? options.session : { id: 's1', header: { cwd: root }, seq: 20, snapshotEvents: () => [] }
  const summary = {
    turn: 1,
    cwd: root,
    total: 2,
    added: 3,
    deleted: 1,
    files: [
      { path: 'b.ts', display: 'b.ts', added: 2, deleted: 1 },
      { path: 'secret/s.txt', display: 'secret/s.txt', added: 1, deleted: 0 },
    ],
  }
  const workspaceChanges = {
    summary: () => summary,
    diff: async () => ({ kind: 'text', path: 'b.ts', display: 'b.ts', before: true, after: true, coarse: false, hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }] }),
  }
  const edits = []
  let summaryCalls = 0
  const ctx = {
    sessions: { get: id => (session !== null && id === session.id ? session : undefined) },
    fs: {
      async resolve(path) { return { targetKey: path, displayPath: path } },
      async stat() { return { type: 'file', size: 5, version: 'v1' } },
      async readText() { return 'hello' },
    },
    get: name => {
      if (name === 'workspaceChanges') return {
        ...workspaceChanges,
        summary: (...args) => { summaryCalls += 1; return workspaceChanges.summary(...args) },
      }
      if (name === 'configEditor') return { edit: async (entry, change) => { edits.push({ entry, change: change({}) }) } }
      return undefined
    },
    logger: { warn() {} },
  }
  const ledger = {
    ensure() {},
    get: () => ({ cwd: root }),
    turns: () => [record],
    turn: (sessionId, turn) => (sessionId === 's1' && turn === 1 ? record : undefined),
  }
  const capture = options.capture ?? {
    async buildReview() {
      return {
        status: 'pending',
        available: true,
        reason: undefined,
        isLatest: true,
        running: false,
        capturedCount: 1,
        plan: [{ path: join('b.ts'), display: 'b.ts', action: 'restore', before: 'SECRET BEFORE IMAGE', version: 'v1' }],
        conflicts: [],
        nonRevertible: [{ path: join('x.ts'), display: 'x.ts', reason: 'shell-or-external' }],
        skipped: [],
      }
    },
    async buildReviewFromPayload() {
      return {
        status: 'pending',
        available: true,
        reason: undefined,
        isLatest: true,
        running: false,
        capturedCount: 1,
        plan: [{ path: join('a.ts'), display: 'a.ts', action: 'restore' }],
        conflicts: [],
        nonRevertible: [],
        skipped: [],
        fromHistory: true,
      }
    },
    keep: () => 'kept',
    async fileAction() {
      return { code: 'OK', status: 'partial', decision: 'reverted', results: [] }
    },
    async fileActionFromPayload() {
      return { code: 'OK', status: 'partial', decision: 'reverted', results: [] }
    },
    async revert() {
      return { code: 'OK', status: 'reverted', results: [{ path: join('b.ts'), display: 'b.ts', ok: true }] }
    },
  }
  const connectionCtx = {
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route)
          return () => {}
        },
      },
    },
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
  }
  const history = options.history
  registerRoutes(connectionCtx, { ctx, entry: { id: 'include:file-control-engine' } }, state, ledger, capture, history)
  return { routes, state, record, edits, history, summaryCalls: () => summaryCalls }
}

function request(url, options) {
  return new Request(`http://localhost${url}`, options)
}

test('route table contains every documented endpoint', () => {
  const { routes } = makeHarness()
  for (const path of [
    '/api/file-control.turns', '/api/file-control.turn', '/api/file-control.file',
    '/api/file-control.diff',
    '/api/file-control.config', '/api/file-control.review/preview',
    '/api/file-control.review/file',
    '/api/file-control.review/keep', '/api/file-control.review/revert',
  ]) {
    assert.ok(routes.has(path), `missing ${path}`)
  }
})

test('turns and turn routes return the merged view', async () => {
  const { routes } = makeHarness()
  const turnsResponse = await routes.get('/api/file-control.turns').fetch(request('/api/file-control.turns?sessionId=s1'))
  assert.equal(turnsResponse.status, 200)
  const turns = await turnsResponse.json()
  assert.equal(turns.latestTurn, 1)
  assert.equal(turns.turns[0].denied, 1)
  assert.equal(turns.turns[0].changedFiles, 2)
  assert.equal(turns.turns[0].readFiles, 1)
  assert.equal(turns.policy.autoOpen, 'changes')

  const turnResponse = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=1'))
  assert.equal(turnResponse.status, 200)
  const turn = await turnResponse.json()
  assert.equal(turn.turn, 1)
  assert.equal(turn.reads[0].display, 'a.ts')
  assert.equal(turn.searches[0].pattern, 'TODO')
  assert.equal(turn.denied[0].path, 'secret/s.txt')
  assert.ok(Array.isArray(turn.files))
  assert.equal(turn.review.plan[0].before, undefined, 'captured content must never reach the browser')
  assert.ok(turn.counts.changed >= 1)
})

test('a live replay without captures uses the persisted review state', async () => {
  const payload = {
    version: 1,
    sessionId: 's1',
    turn: 1,
    ended: true,
    startedAt: 1,
    cwd: root,
    summary: { total: 1, added: 2, deleted: 1, files: [{ path: 'a.ts', display: 'a.ts', added: 2, deleted: 1 }] },
    files: [{ path: join('a.ts'), display: 'a.ts', changed: true }],
    counts: { changed: 1, read: 0, blocked: 0 },
    reads: [], writes: [], deletes: [], searches: [], shell: [], others: [], denied: [],
    review: { status: 'reverted', captures: [], decisions: [] },
    diffs: {},
    degraded: [],
  }
  const history = { load: async () => payload, list: async () => [payload], updateReviewStatus: async () => {} }
  const capture = {
    async buildReview() { throw new Error('a stale live review must not shadow the persisted state') },
    async buildReviewFromPayload() {
      return {
        status: 'reverted', available: false, capturedCount: 0,
        plan: [], conflicts: [], nonRevertible: [], skipped: [], fileDecisions: [],
      }
    },
  }
  const { routes } = makeHarness({ capture, history })
  const response = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=1'))
  assert.equal(response.status, 200)
  const turn = await response.json()
  assert.equal(turn.persisted, true)
  assert.equal(turn.review.status, 'reverted')
  assert.equal(turn.review.available, false)
})

test('diff route serves the workspace comparison', async () => {
  const { routes } = makeHarness()
  const response = await routes.get('/api/file-control.diff').fetch(request('/api/file-control.diff?sessionId=s1&turn=1&index=0'))
  assert.equal(response.status, 200)
  const diff = await response.json()
  assert.equal(diff.kind, 'text')
  assert.deepEqual(diff.hunks[0].lines, ['-old', '+new'])
})

test('config route reads and persists a candidate', async () => {
  const { routes, state, edits } = makeHarness()
  const getResponse = await routes.get('/api/file-control.config').fetch(request('/api/file-control.config'))
  assert.equal(getResponse.status, 200)
  assert.equal((await getResponse.json()).config.autoOpen, 'changes')

  const postResponse = await routes.get('/api/file-control.config').fetch(request('/api/file-control.config', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ config: { ...state.config, autoOpen: 'off' } }),
  }))
  assert.equal(postResponse.status, 200)
  const saved = await postResponse.json()
  assert.equal(saved.config.autoOpen, 'off')
  assert.equal(edits.length, 1)
  assert.equal(state.config.autoOpen, 'off')
})

test('the file route serves a whole file for the separate tab', async () => {
  const { routes } = makeHarness()
  const response = await routes.get('/api/file-control.file').fetch(request('/api/file-control.file?sessionId=s1&turn=1&index=0'))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.content, 'hello')
  assert.equal(body.index, 0)
  assert.equal(typeof body.display, 'string')
})

test('self-computed diffs are served for indexes outside the workspace summary', async () => {
  const { routes, record } = makeHarness()
  const extra = join('c.ts')
  record.writes.push({ path: extra, via: 'edit', seq: 7, ok: true })
  record.selfDiffs.set(pathKey(extra), {
    index: 2,
    added: 1,
    deleted: 1,
    diff: { kind: 'text', display: 'c.ts', hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }] },
  })
  const turnResponse = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=1'))
  assert.equal(turnResponse.status, 200)
  const turn = await turnResponse.json()
  const row = turn.files.find(file => file.display === 'c.ts')
  assert.equal(row.index, 2)
  assert.equal(row.selfDiff, true)
  const diffResponse = await routes.get('/api/file-control.diff').fetch(request('/api/file-control.diff?sessionId=s1&turn=1&index=2'))
  assert.equal(diffResponse.status, 200)
  assert.deepEqual((await diffResponse.json()).hunks[0].lines, ['-old', '+new'])
})

test('the turn catalog caches merged counts per record', async () => {
  const { routes, summaryCalls } = makeHarness()
  const first = await routes.get('/api/file-control.turns').fetch(request('/api/file-control.turns?sessionId=s1'))
  assert.equal(first.status, 200)
  const second = await routes.get('/api/file-control.turns').fetch(request('/api/file-control.turns?sessionId=s1'))
  assert.equal(second.status, 200)
  // One summary read for the first merge; the second request reuses the cache.
  assert.equal(summaryCalls(), 1)
})

test('review routes preview, keep and revert', async () => {
  const { routes } = makeHarness()
  const perFile = await routes.get('/api/file-control.review/file').fetch(request('/api/file-control.review/file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1, path: join('b.ts'), action: 'revert' }),
  }))
  assert.equal(perFile.status, 200)
  assert.equal((await perFile.json()).status, 'partial')
  const preview = await routes.get('/api/file-control.review/preview').fetch(request('/api/file-control.review/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(preview.status, 200)
  const previewBody = await preview.json()
  assert.equal(previewBody.plan.length, 1)
  assert.equal(previewBody.plan[0].before, undefined)

  const keep = await routes.get('/api/file-control.review/keep').fetch(request('/api/file-control.review/keep', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(keep.status, 200)
  assert.equal((await keep.json()).status, 'kept')

  const revert = await routes.get('/api/file-control.review/revert').fetch(request('/api/file-control.review/revert', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(revert.status, 200)
  assert.equal((await revert.json()).status, 'reverted')
})

test('a persisted revert is not overwritten by a stale live review', async () => {
  const payload = {
    version: 1,
    sessionId: 's1',
    turn: 1,
    ended: true,
    startedAt: 1,
    cwd: root,
    files: [{ path: join('a.ts'), display: 'a.ts', changed: true }],
    counts: { changed: 1, read: 0, blocked: 0 },
    review: { status: 'pending', captures: [], decisions: [] },
  }
  const updates = []
  const history = {
    load: async () => payload,
    list: async () => [payload],
    updateReviewStatus: async (...args) => { updates.push(args) },
  }
  const capture = {
    async revert() { throw new Error('the live branch must not run') },
    async buildReview() { throw new Error('a stale live review must not overwrite the payload') },
    async revertFromPayload(target) {
      target.review.decisions = [{ path: join('a.ts'), status: 'reverted' }]
      return { code: 'OK', status: 'reverted', results: [{ path: join('a.ts'), display: 'a.ts', ok: true }] }
    },
  }
  const { routes } = makeHarness({ capture, history })
  const response = await routes.get('/api/file-control.review/revert').fetch(request('/api/file-control.review/revert', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(response.status, 200)
  assert.equal((await response.json()).status, 'reverted')
  assert.equal(updates.length, 1)
  assert.equal(updates[0][2], 'reverted')
  assert.deepEqual(updates[0][3], [{ path: join('a.ts'), status: 'reverted' }])
})

test('a non-live session falls back to persisted turns and diffs', async () => {
  const payload = {
    version: 1,
    sessionId: 'cold',
    turn: 1,
    ended: true,
    startedAt: 1,
    cwd: root,
    summary: { total: 1, added: 2, deleted: 1, files: [{ path: 'a.ts', display: 'a.ts', added: 2, deleted: 1 }] },
    files: [{ path: join('a.ts'), display: 'a.ts', mark: 'M', ops: ['write'], read: false, changed: true, blocked: false, failed: false, added: 2, deleted: 1, index: 0 }],
    counts: { changed: 1, read: 0, blocked: 0 },
    reads: [], writes: [], deletes: [], searches: [], shell: [], others: [], denied: [],
    review: { status: 'pending', captures: [{ path: join('a.ts'), display: 'a.ts', kind: 'text', before: 'OLD' }] },
    diffs: { 0: { kind: 'text', display: 'a.ts', hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }] } },
    degraded: [],
  }
  const history = {
    list: async sessionId => (sessionId === 'cold' ? [payload] : []),
    load: async (sessionId, turn) => (sessionId === 'cold' && turn === 1 ? payload : undefined),
    updateReviewStatus: async () => {},
  }
  const { routes } = makeHarness({ session: null, history })
  const turnsResponse = await routes.get('/api/file-control.turns').fetch(request('/api/file-control.turns?sessionId=cold'))
  assert.equal(turnsResponse.status, 200)
  const turns = await turnsResponse.json()
  assert.equal(turns.historical, true)
  assert.equal(turns.turns[0].changedFiles, 1)
  const turnResponse = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=cold&turn=1'))
  assert.equal(turnResponse.status, 200)
  const turn = await turnResponse.json()
  assert.equal(turn.persisted, true)
  assert.equal(turn.files[0].display, 'a.ts')
  assert.equal(turn.review.plan[0].display, 'a.ts')
  const diffResponse = await routes.get('/api/file-control.diff').fetch(request('/api/file-control.diff?sessionId=cold&turn=1&index=0'))
  assert.equal(diffResponse.status, 200)
  assert.deepEqual((await diffResponse.json()).hunks[0].lines, ['-old', '+new'])
})

test('unknown sessions and turns answer structured 404s', async () => {
  const { routes } = makeHarness()
  const unknownSession = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=nope&turn=1'))
  assert.equal(unknownSession.status, 404)
  assert.equal((await unknownSession.json()).error.code, 'SESSION_NOT_LIVE')
  const unknownTurn = await routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=99'))
  assert.equal(unknownTurn.status, 404)
  assert.equal((await unknownTurn.json()).error.code, 'TURN_NOT_FOUND')
})
