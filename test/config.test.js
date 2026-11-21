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
  assert.equal(config.review.retainTurns, 1)
  assert.equal(config.review.maxMemoryBytes, 32 * 1024 * 1024)
  assert.equal(config.review.selfDiff, true)
  assert.equal(config.review.maxSelfDiffLines, 4000)
  assert.equal(config.history.mode, 'full')
  assert.equal(config.history.turns, 1)
  assert.equal(config.history.maxSessionBytes, 32 * 1024 * 1024)
  assert.equal(config.ui.maxOpenDiffs, 3)
  assert.equal(config.ui.maxFileBytes, 2 * 1024 * 1024)
  assert.equal(config.ui.maxFileLines, 5000)
})

test('numeric caps and history mode are clamped/validated independently', () => {
  const warnings = []
  const config = normalizeConfig({
    review: { retainTurns: 999, maxMemoryBytes: 1, maxFiles: 0, maxFileBytes: 1, selfDiff: false, maxSelfDiffLines: 1 },
    history: { mode: 'forever', turns: 0, maxFiles: 9999, maxDiffBytes: 1, maxTurnBytes: 1, maxSessionBytes: 1 },
    ui: { maxOpenDiffs: 100, maxFileBytes: 1, maxFileLines: 1 },
  }, message => warnings.push(message))
  assert.equal(config.review.retainTurns, 10)
  assert.equal(config.review.maxMemoryBytes, 1024 * 1024)
  assert.equal(config.review.maxFiles, 1)
  assert.equal(config.review.maxFileBytes, 4096)
  assert.equal(config.review.selfDiff, false)
  assert.equal(config.review.maxSelfDiffLines, 100)
  assert.equal(config.history.mode, 'full')
  assert.equal(config.history.turns, 1)
  assert.equal(config.history.maxFiles, 500)
  assert.equal(config.history.maxDiffBytes, 4096)
  assert.equal(config.history.maxTurnBytes, 64 * 1024)
  assert.equal(config.history.maxSessionBytes, 1024 * 1024)
  assert.equal(config.ui.maxOpenDiffs, 20)
  assert.equal(config.ui.maxFileBytes, 64 * 1024)
  assert.equal(config.ui.maxFileLines, 100)
  assert.ok(warnings.some(message => message.includes('history.mode')))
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
  assert.equal(published.history.mode, 'full')
  assert.equal(published.ui.maxOpenDiffs, 3)
  assert.equal(published.ui.maxFileBytes, 2 * 1024 * 1024)
  assert.equal(published.ui.maxFileLines, 5000)
  assert.equal(published.review.selfDiff, true)
})
