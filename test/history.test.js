import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { createHistory } from '../src/host/history.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'

function makeRecord(turn, before = 'OLD CONTENT') {
  const captures = new Map()
  captures.set('c:/work/a.ts', {
    path: join(root, 'a.ts'),
    display: 'a.ts',
    before,
    beforeVersion: 'v1',
    afterExists: true,
    afterVersion: 'v2',
    kind: 'text',
  })
  return {
    turn,
    startedAt: 1,
    ended: true,
    reads: [{ path: 'a.ts', via: 'read', seq: 1, ok: true }],
    writes: [{ path: 'a.ts', via: 'edit', seq: 2, ok: true }],
    deletes: [],
    searches: [],
    shell: [],
    others: [],
    denied: [],
    changesSeq: 10,
    truncated: false,
    captures,
    review: { status: 'pending', frozen: null },
  }
}

function makeHarness() {
  const state = { config: normalizeConfig({ history: { turns: 1, maxTurnBytes: 67108864 } }), compiledRules: [] }
  const summary = {
    turn: 1,
    cwd: root,
    total: 1,
    added: 2,
    deleted: 1,
    files: [{ path: 'a.ts', display: 'a.ts', added: 2, deleted: 1 }],
  }
  const ctx = {
    logger: { warn() {} },
    get(name) {
      if (name !== 'workspaceChanges') return undefined
      return {
        summary: () => summary,
        diff: async () => ({ kind: 'text', path: 'a.ts', display: 'a.ts', before: true, after: true, hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new'] }] }),
      }
    },
  }
  const ledger = { get: () => ({ cwd: root }) }
  return { state, ctx, ledger }
}

test('persists one finished turn, reloads it, and keeps only the configured number', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fce-history-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = temp
  try {
    const { state, ctx, ledger } = makeHarness()
    const history = createHistory(ctx, state, ledger)
    const session = { id: 's1', header: { cwd: root } }
    await history.persistTurn(session, makeRecord(1))
    const payload = await history.load('s1', 1)
    assert.equal(payload.turn, 1)
    assert.equal(payload.summary.files.length, 1)
    assert.equal(payload.files[0].changed, true)
    assert.equal(payload.review.captures[0].before, 'OLD CONTENT')
    assert.equal(payload.review.captures[0].afterVersion, 'v2')
    assert.equal(payload.diffs[0].hunks[0].lines[1], '+new')

    await history.updateReviewStatus('s1', 1, 'kept')
    const kept = await history.load('s1', 1)
    assert.equal(kept.review.status, 'kept')

    await history.persistTurn(session, makeRecord(2))
    const all = await history.list('s1')
    assert.equal(all.length, 1)
    assert.equal(all[0].turn, 2)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(temp, { recursive: true, force: true })
  }
})

test('diffs-only mode omits before-images, off mode writes nothing', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fce-history-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = temp
  try {
    const { state, ctx, ledger } = makeHarness()
    state.config.history.mode = 'diffs'
    const history = createHistory(ctx, state, ledger)
    const session = { id: 's2', header: { cwd: root } }
    await history.persistTurn(session, makeRecord(1))
    const payload = await history.load('s2', 1)
    assert.equal(payload.review.status, 'unavailable')
    assert.deepEqual(payload.review.captures, [])
    assert.ok(payload.diffs[0] !== undefined)

    state.config.history.mode = 'off'
    await history.persistTurn(session, makeRecord(2))
    assert.equal(await history.load('s2', 2), undefined)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(temp, { recursive: true, force: true })
  }
})
