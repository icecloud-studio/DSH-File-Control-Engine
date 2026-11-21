import assert from 'node:assert/strict'
import { sep } from 'node:path'
import test from 'node:test'
import { apply } from '../index.js'
import { isInside, normalizePath } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const join = name => `${root}${sep}${name}`
const secret = join('secret')

/** In-memory filesystem used by the fake `ctx.fs`. */
function makeFilesystem() {
  const files = new Map([[normalizePath(join('b.ts')), { content: 'before', version: 'v1' }]])
  return {
    files,
    writes: [],
    async resolve(path) {
      return { targetKey: normalizePath(path), displayPath: path }
    },
    async stat(target) {
      const entry = files.get(target.targetKey)
      if (entry === undefined) return undefined
      return { type: 'file', version: entry.version, size: entry.content.length }
    },
    async readText(target) {
      const entry = files.get(target.targetKey)
      if (entry === undefined) throw new Error('missing')
      return entry.content
    },
    async writeText(target, content, expected) {
      if (expected?.kind === 'createIfAbsent' && files.has(target.targetKey)) throw new Error('exists')
      if (expected?.kind === 'replaceIfVersion' && files.get(target.targetKey)?.version !== expected.version) throw new Error('version')
      const version = `w${files.size + 1}`
      files.set(target.targetKey, { content, version })
      this.writes.push({ path: target.targetKey, content })
      return { operation: files.has(target.targetKey) ? 'update' : 'create', version, before: null, after: content }
    },
    async deleteFile(target, expected) {
      const entry = files.get(target.targetKey)
      if (entry === undefined) throw new Error('missing')
      if (expected?.version !== undefined && entry.version !== expected.version) throw new Error('version')
      files.delete(target.targetKey)
      return { before: entry.content }
    },
    contains(parent, child) {
      return isInside(String(parent.targetKey), String(child.targetKey))
    },
  }
}

/** Build the fake Host root, run apply, and return the captured wiring. */
function makeHarness() {
  const listeners = new Map()
  const routes = new Map()
  const guards = []
  const promptSections = []
  const commands = []
  const fs = makeFilesystem()
  const session = { id: 's1', header: { cwd: root }, seq: 100, snapshotEvents: () => [] }
  const agents = { turnBoundaryOf: () => ({ lastTurn: 1 }), get: () => ({ status: 'idle' }) }
  const ctx = {
    fiber: { entry: { id: 'include:file-control-engine' } },
    logger: { warn() {} },
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    on(name, listener) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(listener)
      return () => {}
    },
    inject(deps, callback) {
      callback(ctx)
      return { then: resolve => resolve() }
    },
    get(name) {
      if (name === 'configEditor') return { edit: async () => {} }
      return undefined
    },
    tools: {
      guard(listener) {
        guards.push(listener)
        return () => {}
      },
    },
    systemPrompt: {
      section(section) {
        promptSections.push(section)
        return () => {}
      },
    },
    commands: {
      register(definition) {
        commands.push(definition)
        return () => {}
      },
    },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route)
          return () => {}
        },
      },
    },
    sessions: {
      list: () => [],
      get: id => (id === 's1' ? session : undefined),
    },
    agents,
    fs,
    workingDirectory: {
      get: () => root,
      defaultDirectory: root,
    },
  }
  apply(ctx, { protection: { rules: [{ path: secret, note: '' }] }, history: { mode: 'off' } })
  return { ctx, session, listeners, routes, guards, promptSections, commands, fs }
}

/** Dispatch one durable event through the registered session listener. */
function emit(harness, type, data, seq) {
  for (const listener of harness.listeners.get('session/event') ?? []) {
    listener(harness.session, { type, seq, time: 1_000 + seq, data })
  }
}

function request(url, options) {
  return new Request(`http://localhost${url}`, options)
}

test('Host apply wires the guard, prompt, routes and command', () => {
  const harness = makeHarness()
  assert.equal(harness.guards.length, 1)
  assert.equal(harness.promptSections.length, 1)
  assert.equal(harness.commands.length, 1)
  assert.equal(harness.commands[0].name, 'sentinel')
  assert.equal(harness.routes.size, 7)
  assert.ok((harness.listeners.get('session/event') ?? []).length >= 1)
})

test('a replayed PROTECTED_PATH tool result restores the denial bucket', async () => {
  const harness = makeHarness()
  // The agent projection may already point at a later turn when a plugin
  // reloads mid-turn; replay must still attribute the denial to the event turn.
  harness.ctx.agents.turnBoundaryOf = () => ({ lastTurn: 5 })
  emit(harness, 'turn/start', { turn: 1 }, 0)
  emit(harness, 'tool/call', {
    turn: 1, step: 1, callId: 'r1', name: 'read', arguments: JSON.stringify({ file_path: join('secret', 'replayed.txt') }),
  }, 1)
  emit(harness, 'tool/result', {
    turn: 1,
    step: 1,
    message: { source: { callId: 'r1' }, toolCallId: 'r1', isError: true },
    error: { name: 'ProtectedPathDeniedError', code: 'PROTECTED_PATH', reason: secret },
  }, 2)
  emit(harness, 'turn/end', { turn: 1, reason: { kind: 'completed' } }, 3)
  const response = await harness.routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=1'))
  assert.equal(response.status, 200)
  const turn = await response.json()
  assert.equal(turn.denied.length, 1)
  assert.equal(turn.denied[0].rule, secret)
  assert.equal(turn.review.plan.length, 0)
})

test('a full fake turn flows from events to the panel route and a revert', async () => {
  const harness = makeHarness()
  emit(harness, 'turn/start', { turn: 1 }, 0)
  emit(harness, 'tool/call', {
    turn: 1, step: 1, callId: 'c1', name: 'read', arguments: JSON.stringify({ file_path: join('a.ts') }),
  }, 1)
  emit(harness, 'tool/result', {
    turn: 1, step: 1, message: { source: { callId: 'c1' }, toolCallId: 'c1', isError: false },
  }, 2)
  emit(harness, 'tool/call', {
    turn: 1, step: 1, callId: 'c2', name: 'edit', arguments: JSON.stringify({ file_path: join('b.ts'), old_string: 'x', new_string: 'y' }),
  }, 3)
  const preExecute = (harness.listeners.get('tools/pre-execute') ?? [])[0]
  const exec = {
    name: 'edit',
    callId: 'c2',
    arguments: { file_path: join('b.ts'), old_string: 'x', new_string: 'y' },
    agent: { session: harness.session },
    signal: new AbortController().signal,
  }
  const decision = await preExecute(exec, () => Promise.resolve({ kind: 'allow' }))
  assert.equal(decision.kind, 'allow')
  emit(harness, 'tool/result', {
    turn: 1, step: 1, message: { source: { callId: 'c2' }, toolCallId: 'c2', isError: false },
  }, 4)
  emit(harness, 'workspace/changes', { turn: 1 }, 5)
  emit(harness, 'turn/end', { turn: 1, reason: { kind: 'completed' } }, 6)

  // A blocked read is recorded in the same turn's denial bucket.
  const denial = harness.guards[0]({
    name: 'read',
    callId: 'c3',
    arguments: { file_path: join('secret', 'key.txt') },
    agent: { session: harness.session },
    signal: new AbortController().signal,
  })
  assert.equal(denial.info.code, 'PROTECTED_PATH')

  const turnResponse = await harness.routes.get('/api/file-control.turn').fetch(request('/api/file-control.turn?sessionId=s1&turn=1'))
  assert.equal(turnResponse.status, 200)
  const turn = await turnResponse.json()
  assert.ok(turn.files.some(file => file.display === 'a.ts' && file.read === true))
  assert.ok(turn.files.some(file => file.display === 'b.ts' && file.changed === true))
  assert.equal(turn.denied.length, 1)
  assert.equal(turn.review.capturedCount, 1)
  assert.equal(turn.review.available, true)
  assert.equal(turn.review.plan[0].before, undefined)
  assert.equal(turn.review.plan[0].action, 'restore')

  const preview = await harness.routes.get('/api/file-control.review/preview').fetch(request('/api/file-control.review/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(preview.status, 200)
  assert.equal((await preview.json()).plan[0].action, 'restore')

  const revert = await harness.routes.get('/api/file-control.review/revert').fetch(request('/api/file-control.review/revert', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', turn: 1 }),
  }))
  assert.equal(revert.status, 200)
  const outcome = await revert.json()
  assert.equal(outcome.status, 'reverted')
  assert.equal(harness.fs.files.get(normalizePath(join('b.ts'))).content, 'before')
  assert.equal(harness.fs.writes.length, 1)
})
