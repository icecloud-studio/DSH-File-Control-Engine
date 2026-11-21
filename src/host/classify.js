/**
 * Turn a `tool/call` event into the file activities the panel records.
 * Pure: input is the durable tool name plus its raw argument JSON string.
 */
import { looksLikePath, safeParseJson, walkStrings } from './util.js'
import { pathsFromPatch } from './patch.js'
import { extractStringFields } from './json-fields.js'

/** The only fields these tools need; everything else (file contents) is skipped. */
const STRING_FIELDS = Object.freeze({
  read: ['file_path'],
  read_image: ['file_path'],
  write: ['file_path'],
  edit: ['file_path'],
  str_replace_editor: ['path', 'command'],
  apply_patch: ['input'],
  grep: ['pattern', 'path', 'include'],
  glob: ['pattern', 'path'],
  pwsh: ['command', 'workdir'],
  bash: ['command', 'workdir'],
  terminal_send: ['text'],
  terminal_open: ['cwd'],
  office_render: ['input'],
  office_convert: ['input'],
  office_recalculate: ['input'],
})

/** Tools that never reveal or touch files; skipped by the generic path walk. */
const NON_FILE_TOOLS = new Set([
  'todo_write', 'ask_user_question', 'update_goal', 'create_goal', 'get_goal', 'wait_agent',
  'list_agents', 'send_message', 'list_subagent_models', 'web_search', 'web_fetch', 'skill',
  'cordis_inspect_list', 'cordis_inspect_query', 'cordis_inspect_self', 'workflow',
  'subagent', 'subagent_fork', 'interrupt_agent', 'team_task_create', 'team_task_get',
  'team_task_list', 'team_task_update', 'spawn_teammate', 'session_search', 'session_trace',
])

/** Editor commands that only read. */
const VIEW_COMMANDS = new Set(['view'])

/** An empty classification result. */
function empty() {
  return { reads: [], writes: [], deletes: [], searches: [], shell: [], others: [] }
}

/**
 * Classify one tool call.
 * @param tool - model-facing tool name.
 * @param rawArguments - the durable `tool/call.arguments` JSON string (or parsed object).
 * @returns activity buckets; paths stay exactly as the model wrote them.
 */
export function classifyCall(tool, rawArguments) {
  const result = empty()
  let args
  if (typeof rawArguments === 'string') {
    const fields = STRING_FIELDS[tool]
    if (fields === undefined) {
      args = safeParseJson(rawArguments)
    } else {
      // Avoid materialising a large `content`/`old_string`/`new_string` value:
      // decode only the few strings this classifier reads.
      const extracted = extractStringFields(rawArguments, fields)
      args = extracted === undefined ? safeParseJson(rawArguments) : extracted
    }
  } else {
    args = rawArguments
  }
  if (args === undefined || args === null || typeof args !== 'object') {
    if (typeof tool === 'string' && tool.length > 0) result.others.push({ tool, path: undefined })
    return result
  }
  switch (tool) {
    case 'read':
    case 'read_image':
      if (typeof args.file_path === 'string') result.reads.push({ path: args.file_path, via: tool })
      return result
    case 'write':
      if (typeof args.file_path === 'string') result.writes.push({ path: args.file_path, via: 'write' })
      return result
    case 'edit':
      if (typeof args.file_path === 'string') result.writes.push({ path: args.file_path, via: 'edit' })
      return result
    case 'str_replace_editor': {
      if (typeof args.path !== 'string') return result
      const command = typeof args.command === 'string' ? args.command : ''
      if (VIEW_COMMANDS.has(command)) result.reads.push({ path: args.path, via: 'str_replace_editor view' })
      else result.writes.push({ path: args.path, via: `str_replace_editor ${command || 'write'}`.trim() })
      return result
    }
    case 'apply_patch': {
      const parsed = pathsFromPatch(args.input)
      const adds = new Set(parsed.adds)
      for (const path of parsed.writes) result.writes.push({ path, via: adds.has(path) ? 'apply_patch add' : 'apply_patch update' })
      for (const path of parsed.deletes) result.deletes.push({ path, via: 'apply_patch delete' })
      return result
    }
    case 'grep':
      result.searches.push({
        tool: 'grep',
        pattern: typeof args.pattern === 'string' ? args.pattern : '',
        path: typeof args.path === 'string' ? args.path : undefined,
        include: typeof args.include === 'string' ? args.include : undefined,
      })
      return result
    case 'glob':
      result.searches.push({
        tool: 'glob',
        pattern: typeof args.pattern === 'string' ? args.pattern : '',
        path: typeof args.path === 'string' ? args.path : undefined,
      })
      return result
    case 'pwsh':
    case 'bash':
      result.shell.push({
        command: typeof args.command === 'string' ? args.command : '',
        workdir: typeof args.workdir === 'string' ? args.workdir : undefined,
      })
      return result
    case 'terminal_send':
      result.shell.push({ command: typeof args.text === 'string' ? args.text : '', workdir: undefined })
      return result
    case 'terminal_open':
      if (typeof args.cwd === 'string') result.others.push({ tool, path: args.cwd })
      return result
    case 'office_render':
    case 'office_convert':
    case 'office_recalculate':
      if (typeof args.input === 'string') result.others.push({ tool, path: args.input })
      return result
    case 'present':
      if (Array.isArray(args.files)) {
        for (const file of args.files) {
          if (file !== null && typeof file === 'object' && typeof file.path === 'string') result.others.push({ tool, path: file.path })
        }
      }
      return result
    default:
      break
  }
  if (typeof tool === 'string' && (NON_FILE_TOOLS.has(tool) || tool.startsWith('cordis_'))) return result
  const seen = new Set()
  walkStrings(args, (value) => {
    if (result.others.length >= 20) return
    if (!looksLikePath(value) || seen.has(value)) return
    seen.add(value)
    result.others.push({ tool, path: value })
  }, { maxDepth: 4, maxLength: 2000 })
  return result
}

/** Whether a mutation tool call has any mutation target, for capture. */
export function mutationTargets(tool, args) {
  const classification = classifyCall(tool, args)
  return classification.writes.map(entry => entry.path)
}
