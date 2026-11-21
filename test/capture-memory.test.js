import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { compileRules } from '../src/host/rules.js'
import { createCapture } from '../src/host/capture.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'

test('the before-image memory cap turns an oversized capture into a skip marker', async () => {
  const state = {
    config: normalizeConfig({
      review: { maxMemoryBytes: 1024 * 1024, maxFileBytes: 4 * 1024 * 1024, maxFiles: 10, retainTurns: 1 },
      history: { mode: 'off' },
    }),
    compiledRules: compileRules([]),
  }
  const captures = new Map()
  const record = { captures, review: { status: 'pending', frozen: null } }
  const ledger = {
    turn: () => record,
    addCapture: (sessionId, turn, entry) => {
      const key = String(entry.path).toLowerCase()
      if (captures.has(key)) return false
      captures.set(key, entry)
      return true
    },
    turns: () => [record],
    latest: () => record,
  }
  const content = 'x'.repeat(600 * 1024)
  const files = new Map([[`${root}${process.platform === 'win32' ? '\\' : '/'}big.ts`, content]])
  const fs = {
    async resolve(path) { return { targetKey: path } },
    async stat(target) {
      const text = files.get(target.targetKey)
      return text === undefined ? undefined : { type: 'file', size: text.length, version: 'v1' }
    },
    async readText(target) { return files.get(target.targetKey) },
  }
  const ctx = {
    logger: { warn() {} },
    fs,
    workingDirectory: { get: () => root },
    sessions: { get: () => undefined },
    agents: { turnBoundaryOf: () => ({ lastTurn: 1 }), get: () => ({ status: 'idle' }) },
  }
  const capture = createCapture(ctx, state, ledger)
  const exec = { agent: { session: { id: 's1', header: { cwd: root } } }, signal: undefined }
  await capture.captureBefore(exec, [`${root}${process.platform === 'win32' ? '\\' : '/'}big.ts`])
  assert.equal(captures.size, 1)
  const entry = [...captures.values()][0]
  assert.equal(entry.kind, 'skip-memory')
  assert.equal(entry.before, null)
})
