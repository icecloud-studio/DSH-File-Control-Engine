import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import test from 'node:test'
import { compileRules, literalMatch, matchPath, pathArgsForTool, searchOverlap, shellCandidates, usesFilesystemSeam, wildcardFree } from '../src/host/rules.js'
import { normalizePath } from '../src/host/util.js'

const base = process.platform === 'win32' ? 'C:\\work' : '/work'
const secrets = process.platform === 'win32' ? 'C:\\work\\secrets' : '/work/secrets'

test('matchPath protects a directory subtree and respects path boundaries', () => {
  const compiled = compileRules([{ path: secrets, note: 'keys' }])
  assert.equal(matchPath(secrets, compiled)?.note, 'keys')
  assert.equal(matchPath(`${secrets}\\a.txt`, compiled)?.note, 'keys')
  assert.equal(matchPath(process.platform === 'win32' ? 'C:\\work\\secrets2\\a.txt' : '/work/secrets2/a.txt', compiled), undefined)
})

test('matchPath is case-insensitive on Windows', () => {
  if (process.platform !== 'win32') return
  const compiled = compileRules([{ path: 'C:\\Work\\Secrets', note: '' }])
  assert.notEqual(matchPath('c:\\work\\secrets\\a.txt', compiled), undefined)
})

test('normalizePath collapses dot segments and expands home', () => {
  assert.equal(normalizePath('~/x', base), normalizePath(`${homedir()}\\x`, base))
  assert.equal(normalizePath('a/../b', base), normalizePath('b', base))
})

test('literalMatch finds an absolute rule in a command text', () => {
  const compiled = compileRules([{ path: secrets, note: '' }])
  assert.notEqual(literalMatch(`Get-Content "${secrets}\\key.pem"`, compiled), undefined)
  assert.equal(literalMatch('Get-Content C:\\other\\x', compiled), undefined)
})

test('shellCandidates follows cd and expands environment prefixes', () => {
  const candidates = shellCandidates(`cd "${secrets}"; Get-Content key.pem`, base)
  const paths = candidates.map(candidate => candidate.path)
  assert.ok(paths.includes(normalizePath(secrets, base)))
  assert.ok(paths.includes(normalizePath(`${secrets}\\key.pem`, base)))
})

test('shellCandidates skips wildcard tokens but keeps literal rules detectable', () => {
  assert.equal(wildcardFree('*.log'), false)
  const candidates = shellCandidates('Remove-Item *.log', base)
  assert.equal(candidates.some(candidate => candidate.path.endsWith('.log')), false)
})

test('searchOverlap denies an unscoped search when the cwd contains a protected root', () => {
  const compiled = compileRules([{ path: secrets, note: '' }])
  assert.notEqual(searchOverlap({ pattern: 'x' }, base, compiled), undefined)
  assert.notEqual(searchOverlap({ pattern: 'x', path: base }, base, compiled), undefined)
})

test('searchOverlap ignores an unrelated scope', () => {
  const compiled = compileRules([{ path: secrets, note: '' }])
  const other = process.platform === 'win32' ? 'D:\\other' : '/other'
  assert.equal(searchOverlap({ pattern: 'x', path: other }, base, compiled), undefined)
})

test('pathArgsForTool reads apply_patch headers and present files', () => {
  const patch = ['*** Begin Patch', '*** Add File: a.ts', '+x', '*** Update File: b.ts', '*** Move to: c.ts', '*** Delete File: d.ts', '*** End Patch'].join('\n')
  const paths = pathArgsForTool('apply_patch', { input: patch })
  assert.deepEqual(new Set(paths), new Set(['a.ts', 'b.ts', 'c.ts', 'd.ts']))
  assert.deepEqual(pathArgsForTool('present', { files: [{ path: 'x.md' }, { path: 3 }] }), ['x.md'])
  // DSH 0.3 renamed the Office tools and their path argument stays `input`.
  assert.deepEqual(pathArgsForTool('document_render', { input: 'C:\\work\\a.docx' }), ['C:\\work\\a.docx'])
  assert.deepEqual(pathArgsForTool('document_convert', { input: 'C:\\work\\a.xlsx' }), ['C:\\work\\a.xlsx'])
  assert.equal(usesFilesystemSeam('document_render'), true)
})
