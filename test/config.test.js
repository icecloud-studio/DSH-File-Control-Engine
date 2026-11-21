import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULTS, normalizeConfig, publicConfig, validateCandidate } from '../src/host/config.js'

const absolute = process.platform === 'win32' ? 'C:\\secret' : '/secret'

test('normalizeConfig applies defaults for an empty config', () => {
  const config = normalizeConfig({})
  assert.equal(config.protection.mode, 'on')
  assert.equal(config.protection.shellMode, 'scan')
  assert.equal(config.autoOpen, 'changes')
  assert.equal(config.retentionTurns, DEFAULTS.retentionTurns)
  assert.equal(config.review.revertEnabled, true)
})

test('normalizeConfig falls back for invalid enums and clamps numbers', () => {
  const warnings = []
  const config = normalizeConfig({ autoOpen: 'sometimes', protection: { mode: 'maybe', shellMode: 'nope' }, retentionTurns: 9999 }, message => warnings.push(message))
  assert.equal(config.autoOpen, 'changes')
  assert.equal(config.protection.mode, 'on')
  assert.equal(config.protection.shellMode, 'scan')
  assert.equal(config.retentionTurns, 200)
  assert.equal(warnings.length, 3)
})

test('normalizeConfig accepts absolute rules and drops relative/duplicate ones', () => {
  const warnings = []
  const config = normalizeConfig({
    protection: { rules: [absolute, { path: absolute, note: 'dup' }, 'relative/path', { path: absolute.toUpperCase(), note: 'case-dup' }] },
  }, message => warnings.push(message))
  assert.equal(config.protection.rules.length, process.platform === 'win32' ? 1 : 2)
  assert.ok(warnings.some(message => message.includes('not an absolute path')))
})

test('validateCandidate rejects invalid input', () => {
  assert.throws(() => validateCandidate(null), /config must be an object/)
  assert.throws(() => validateCandidate({ protection: { rules: ['relative'] } }), /not an absolute path/)
})

test('publicConfig exposes only the browser-safe shape', () => {
  const config = normalizeConfig({ protection: { rules: [{ path: absolute, note: 'n' }] } })
  const published = publicConfig(config)
  assert.deepEqual(published.protection.rules, [{ path: absolute, note: 'n' }])
  assert.equal(published.review.maxFiles, 50)
})
