import assert from 'node:assert/strict'
import { sep } from 'node:path'
import test from 'node:test'
import { normalizeConfig } from '../src/host/config.js'
import { createGuard } from '../src/host/guard.js'
import { compileRules } from '../src/host/rules.js'
import { isInside } from '../src/host/util.js'

const root = process.platform === 'win32' ? 'C:\\work' : '/work'
const secret = `${root}${sep}secret`
const publicFile = `${root}${sep}src${sep}a.ts`

/**
 * Build a minimal Host context that captures the registered guard and
 * pre-execute listener.
 */
function fakeContext() {
  const captured = { guard: undefined, preExecute: undefined, denied: [], captured: [] }
  const ctx = {
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    on(name, listener) {
      if (name === 'tools/pre-execute') captured.preExecute = listener
      return () => {}
    },
    tools: {
      guard(listener) {
        captured.guard = listener
        return () => {}
      },
    },
    fs: {
      async resolve(path) {
        const link = `${root}${sep}link`
        const mapped = String(path).startsWith(link) ? secret + String(path).slice(link.length) : String(path)
        return { targetKey: mapped, displayPath: path }
      },
      async stat() {
        return { type: 'file', version: 'v1', size: 10 }
      },
      contains(parent, child) {
        return isInside(String(parent.targetKey), String(child.targetKey))
      },
      async readText() {
        return 'before'
      },
    },
    workingDirectory: {
      get: () => root,
      defaultDirectory: root,
    },
    agents: {
      turnBoundaryOf: () => ({ lastTurn: 1 }),
    },
    logger: { warn() {} },
  }
  return { ctx, captured }
}

function makeState(config) {
  const normalized = normalizeConfig(config)
  return { config: normalized, compiledRules: compileRules(normalized.protection.rules) }
}

function exec(name, args) {
  return { name, arguments: args, callId: `call-${name}`, agent: { session: { id: 's1' } }, signal: new AbortController().signal }
}

test('the synchronous guard denies a read under a protected directory', () => {
  const { ctx, captured } = fakeContext()
  const state = makeState({ protection: { rules: [{ path: secret, note: '' }] } })
  const ledger = { recordDenial: denial => captured.denied.push(denial) }
  createGuard(ctx, state, ledger, { captureBefore: async () => {} })
  const denial = captured.guard(exec('read', { file_path: `${secret}${sep}a.txt` }))
  assert.equal(denial.info.code, 'PROTECTED_PATH')
  assert.match(denial.reason, /^\[protected:/)
  assert.match(denial.reason, /Do not retry/)
  assert.equal(captured.denied.length, 1)
})

test('the synchronous guard allows an unrelated path', () => {
  const { ctx, captured } = fakeContext()
  const state = makeState({ protection: { rules: [{ path: secret, note: '' }] } })
  createGuard(ctx, state, { recordDenial() {} }, { captureBefore: async () => {} })
  assert.equal(captured.guard(exec('read', { file_path: publicFile })), undefined)
})

test('grep without an explicit path is denied when the cwd contains a protected root', () => {
  const { ctx, captured } = fakeContext()
  const state = makeState({ protection: { rules: [{ path: secret, note: '' }] } })
  createGuard(ctx, state, { recordDenial() {} }, { captureBefore: async () => {} })
  const denial = captured.guard(exec('grep', { pattern: 'x' }))
  assert.equal(denial.info.code, 'PROTECTED_PATH')
  assert.match(denial.reason, /explicit path/)
})

test('shell scan mode denies a command mentioning the protected path', () => {
  const { ctx, captured } = fakeContext()
  const state = makeState({ protection: { rules: [{ path: secret, note: '' }] } })
  createGuard(ctx, state, { recordDenial() {} }, { captureBefore: async () => {} })
  const denial = captured.guard(exec('pwsh', { command: `Get-Content "${secret}${sep}a.txt"` }))
  assert.equal(denial.info.code, 'PROTECTED_PATH')
  assert.match(denial.reason, /Command:/)
})

test('shell deny mode denies every shell call and off mode does not', () => {
  const denyState = makeState({ protection: { rules: [{ path: secret, note: '' }], shellMode: 'deny' } })
  const deny = fakeContext()
  createGuard(deny.ctx, denyState, { recordDenial() {} }, { captureBefore: async () => {} })
  assert.notEqual(deny.captured.guard(exec('pwsh', { command: 'Get-Location' })), undefined)

  const offState = makeState({ protection: { rules: [{ path: secret, note: '' }], shellMode: 'off' } })
  const off = fakeContext()
  createGuard(off.ctx, offState, { recordDenial() {} }, { captureBefore: async () => {} })
  assert.equal(off.captured.guard(exec('pwsh', { command: `Get-Content "${secret}${sep}a.txt"` })), undefined)
})

test('the async pre-execute listener denies a symlink alias and captures allowed mutations', async () => {
  const { ctx, captured } = fakeContext()
  const state = makeState({ protection: { rules: [{ path: secret, note: '' }] } })
  const captures = []
  createGuard(ctx, state, { recordDenial() {} }, { captureBefore: async (toolExec, paths) => captures.push({ exec: toolExec, paths }) })
  let allowed = false
  const decision = await captured.preExecute(exec('read', { file_path: `${root}${sep}link${sep}alias.txt` }), () => { allowed = true; return Promise.resolve({ kind: 'allow' }) })
  assert.equal(decision.kind, 'deny')
  assert.equal(allowed, false)

  const allowedDecision = await captured.preExecute(exec('edit', { file_path: publicFile }), () => Promise.resolve({ kind: 'allow' }))
  assert.equal(allowedDecision.kind, 'allow')
  assert.equal(captures.length, 1)
  assert.deepEqual(captures[0].paths, [publicFile])
})
