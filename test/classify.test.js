import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyCall } from '../src/host/classify.js'

test('read and read_image classify as reads', () => {
  assert.deepEqual(classifyCall('read', JSON.stringify({ file_path: 'a.ts' })).reads, [{ path: 'a.ts', via: 'read' }])
  assert.equal(classifyCall('read_image', JSON.stringify({ file_path: 'a.png' })).reads[0].via, 'read_image')
})

test('write, edit and str_replace_editor classify as writes', () => {
  assert.equal(classifyCall('write', JSON.stringify({ file_path: 'a.ts', content: 'x' })).writes.length, 1)
  assert.equal(classifyCall('edit', JSON.stringify({ file_path: 'a.ts', old_string: 'a', new_string: 'b' })).writes.length, 1)
  const editor = classifyCall('str_replace_editor', JSON.stringify({ command: 'str_replace', path: 'a.ts' }))
  assert.equal(editor.writes.length, 1)
  const view = classifyCall('str_replace_editor', JSON.stringify({ command: 'view', path: 'a.ts' }))
  assert.equal(view.reads.length, 1)
})

test('apply_patch records add/update/delete and move targets', () => {
  const patch = ['*** Begin Patch', '*** Add File: new.ts', '+x', '*** Update File: old.ts', '*** Move to: moved.ts', '*** Delete File: gone.ts', '*** End Patch'].join('\n')
  const result = classifyCall('apply_patch', JSON.stringify({ input: patch }))
  assert.deepEqual(result.writes.map(entry => entry.via), ['apply_patch add', 'apply_patch update', 'apply_patch update'])
  assert.equal(result.writes.find(entry => entry.path === 'old.ts')?.via, 'apply_patch update')
  assert.ok(result.deletes.some(entry => entry.path === 'gone.ts'))
  assert.ok(result.deletes.some(entry => entry.path === 'old.ts'))
  assert.ok(result.writes.some(entry => entry.path === 'moved.ts'))
})

test('grep and glob classify as searches with scope', () => {
  const grep = classifyCall('grep', JSON.stringify({ pattern: 'TODO', path: 'src' }))
  assert.equal(grep.searches[0].tool, 'grep')
  assert.equal(grep.searches[0].path, 'src')
  const glob = classifyCall('glob', JSON.stringify({ pattern: '*.ts' }))
  assert.equal(glob.searches[0].tool, 'glob')
})

test('shell tools classify as shell entries', () => {
  const pwsh = classifyCall('pwsh', JSON.stringify({ command: 'Get-ChildItem', workdir: 'src' }))
  assert.equal(pwsh.shell[0].command, 'Get-ChildItem')
  assert.equal(pwsh.shell[0].workdir, 'src')
  const terminal = classifyCall('terminal_send', JSON.stringify({ text: 'ls' }))
  assert.equal(terminal.shell[0].command, 'ls')
})

test('present and office tools land in others', () => {
  const present = classifyCall('present', JSON.stringify({ files: [{ path: 'out.md' }] }))
  assert.equal(present.others[0].path, 'out.md')
  const office = classifyCall('office_render', JSON.stringify({ input: 'deck.pptx' }))
  assert.equal(office.others[0].tool, 'office_render')
})

test('unknown/MCP tools get a bounded path scan', () => {
  const mcp = classifyCall('mcp__fs__read', JSON.stringify({ target: 'C:\\secret\\a.txt', mode: 'all' }))
  assert.equal(mcp.others.length, 1)
  assert.equal(mcp.others[0].path, 'C:\\secret\\a.txt')
})

test('invalid argument JSON is recorded as a tool-only other entry', () => {
  const result = classifyCall('read', '{not json')
  assert.equal(result.others[0].tool, 'read')
  assert.equal(result.reads.length, 0)
})

test('non-file tools are ignored by the generic scan', () => {
  const result = classifyCall('todo_write', JSON.stringify({ todos: [{ content: 'C:\\a\\b.txt' }] }))
  assert.equal(result.others.length, 0)
})
