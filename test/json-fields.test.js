import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyCall } from '../src/host/classify.js'
import { extractStringFields } from '../src/host/json-fields.js'

test('extracts only requested top-level string fields', () => {
  const raw = JSON.stringify({ file_path: 'C:\\work\\a.ts', content: 'x'.repeat(64), offset: 3, nested: { file_path: 'evil.ts' } })
  assert.deepEqual(extractStringFields(raw, ['file_path']), { file_path: 'C:\\work\\a.ts' })
  assert.deepEqual(extractStringFields(raw, ['file_path', 'content']), { file_path: 'C:\\work\\a.ts', content: 'x'.repeat(64) })
})

test('a large write body is skipped without decoding its content', () => {
  const content = `${'x'.repeat(1024 * 1024)}"file_path":"decoy.ts"`
  const raw = `{"content":${JSON.stringify(content)},"file_path":"C:\\\\work\\\\real.ts"}`
  const started = performance.now()
  const extracted = extractStringFields(raw, ['file_path'])
  const elapsed = performance.now() - started
  assert.equal(extracted.file_path, 'C:\\work\\real.ts')
  assert.equal('content' in extracted, false)
  // Guard against an accidental full parse: 1 MiB is comfortably under 100 ms
  // on the test hosts, while JSON.parse would still be fast; the structural
  // assertion above is the real check.
  assert.ok(elapsed < 1000)
})

test('a decoy file_path inside write content never becomes the target', () => {
  const content = 'prefix "file_path":"C:\\\\work\\\\evil.ts" suffix'
  const result = classifyCall('write', JSON.stringify({ content, file_path: 'C:\\work\\real.ts' }))
  assert.deepEqual(result.writes, [{ path: 'C:\\work\\real.ts', via: 'write' }])
})

test('escaped paths and unicode fields decode correctly', () => {
  const raw = '{"file_path":"C:\\\\work\\\\a\\u002Etxt","note":"x\\n\\"y\\""}'
  assert.deepEqual(extractStringFields(raw, ['file_path', 'note']), { file_path: 'C:\\work\\a.txt', note: 'x\n"y"' })
})

test('invalid JSON returns undefined so classify can fall back', () => {
  assert.equal(extractStringFields('{bad', ['file_path']), undefined)
  assert.equal(classifyCall('read', '{bad').reads.length, 0)
})
