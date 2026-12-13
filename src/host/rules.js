/**
 * Protected-path rules and every argument/token extraction the guard needs.
 * Pure functions over normalized absolute paths; canonical (realpath) matching
 * stays in the guard because it needs the async filesystem seam.
 */
import { looksLikePath, normalizePath, pathKey, toSlashes } from './util.js'
import { pathsFromPatch } from './patch.js'

/** Tool names that run a shell command string. */
export const SHELL_TOOLS = new Set(['pwsh', 'bash'])
/** Tool names that mutate files through the filesystem seam. */
export const MUTATION_TOOLS = new Set(['write', 'edit', 'apply_patch', 'str_replace_editor'])
/** Tool names whose only argument is a command to type into a shell. */
export const TERMINAL_SEND_TOOLS = new Set(['terminal_send'])
/** MCP tool name prefix. */
export const MCP_PREFIX = 'mcp__'

const DIRECTORY_TOKENS = new Set(['cd', 'chdir', 'set-location', 'sl', 'pushd', 'push-location'])
const TOKEN = /"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s;|&<>(){}]+)/g
const ENV_PREFIXES = ['${env:USERPROFILE}', '${env:HOME}', '$env:USERPROFILE', '$env:HOME', '%USERPROFILE%', '%HOME%', '$HOME']

/** Compile rules for repeated matching. */
export function compileRules(rules) {
  return (Array.isArray(rules) ? rules : [])
    .filter(rule => rule !== null && typeof rule === 'object' && typeof rule.path === 'string')
    .map(rule => ({ path: rule.path, note: typeof rule.note === 'string' ? rule.note : '', key: pathKey(rule.path) }))
}

/** Whether `childKey` equals or lives under `parentKey` (both already normalized). */
function insideKey(parentKey, childKey) {
  if (typeof parentKey !== 'string' || typeof childKey !== 'string') return false
  if (childKey === parentKey) return true
  return parentKey === '/' ? childKey.startsWith('/') : childKey.startsWith(parentKey + '/')
}

/** The first rule containing `absolute`, or undefined. */
export function matchPath(absolute, compiled) {
  if (typeof absolute !== 'string' || absolute.length === 0) return undefined
  // Normalize the candidate once; rules carry their key from compileRules().
  const candidateKey = pathKey(absolute)
  for (const rule of compiled) {
    if (insideKey(rule.key, candidateKey)) return rule
  }
  return undefined
}

/** Whether any rule path appears literally in a command string. */
export function literalMatch(command, compiled) {
  if (typeof command !== 'string' || command.length === 0) return undefined
  const haystack = process.platform === 'win32' ? command.toLowerCase() : command
  const haystackSlashes = process.platform === 'win32' ? toSlashes(command).toLowerCase() : toSlashes(command)
  for (const rule of compiled) {
    const needle = process.platform === 'win32' ? rule.path.toLowerCase() : rule.path
    if (haystack.includes(needle)) return rule
    const slashNeedle = toSlashes(rule.path)
    if (haystackSlashes.includes(process.platform === 'win32' ? slashNeedle.toLowerCase() : slashNeedle)) return rule
  }
  return undefined
}

/** Replace known environment prefixes with the user home before resolution. */
function expandEnvTokens(token) {
  let value = token
  for (const prefix of ENV_PREFIXES) {
    if (value.startsWith(prefix)) {
      const rest = value.slice(prefix.length)
      return `~${rest.startsWith('/') || rest.startsWith('\\') ? rest : '/' + rest}`
    }
  }
  return value
}

/**
 * Extract path candidates from a shell command, following `cd` to keep later
 * relative tokens anchored to the directory the command itself changes into.
 * Wildcard tokens are skipped: they cannot be resolved textually.
 * @param command - shell command text.
 * @param cwd - starting directory.
 * @returns `{ path, raw }` candidates.
 */
export function shellCandidates(command, cwd) {
  const candidates = []
  if (typeof command !== 'string' || command.length === 0) return candidates
  let current = typeof cwd === 'string' && cwd.length > 0 ? cwd : process.cwd()
  let expectDirectory = false
  const tokens = []
  TOKEN.lastIndex = 0
  let match
  while ((match = TOKEN.exec(command)) !== null) {
    const token = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim()
    if (token.length > 0) tokens.push(token)
    if (tokens.length >= 400) break
  }
  for (const rawToken of tokens) {
    let token = expandEnvTokens(rawToken)
    if (expectDirectory) {
      expectDirectory = false
      const directory = wildcardFree(token) ? normalizePath(token, current) : undefined
      if (directory !== undefined) {
        current = directory
        candidates.push({ path: directory, raw: rawToken })
      }
      continue
    }
    const lower = token.toLowerCase()
    if (DIRECTORY_TOKENS.has(lower)) {
      expectDirectory = true
      continue
    }
    if (token.includes('=') && !token.startsWith('=')) {
      const equals = token.indexOf('=')
      token = token.slice(equals + 1)
      if (token.length === 0) continue
    }
    if (token.startsWith('-')) continue
    if (!wildcardFree(token)) continue
    const absolute = normalizePath(token, current)
    if (absolute === undefined) continue
    candidates.push({ path: absolute, raw: rawToken })
  }
  return candidates
}

/** Whether a token can be resolved to one path (no glob metacharacters). */
export function wildcardFree(token) {
  return !/[*?[\]]/.test(token)
}

/**
 * Read the path-bearing arguments of a tool call without classifying it.
 * `apply_patch` and `present` are handled explicitly; everything else uses its
 * documented path key.
 * @returns raw path strings.
 */
export function pathArgsForTool(tool, args) {
  if (tool === null || typeof tool !== 'string' || args === null || typeof args !== 'object') return []
  if (tool === 'apply_patch') {
    const parsed = pathsFromPatch(args.input)
    return [...parsed.writes, ...parsed.deletes]
  }
  if (tool === 'present') {
    if (!Array.isArray(args.files)) return []
    return args.files.map(file => (file !== null && typeof file === 'object' ? file.path : undefined)).filter(path => typeof path === 'string')
  }
  const key = ARG_KEY[tool]
  if (key !== undefined) {
    const value = args[key]
    return typeof value === 'string' && value.length > 0 ? [value] : []
  }
  return []
}

/**
 * Known path-argument keys per tool. Tools not listed here fall back to a
 * string walk (`genericCandidates`), which covers MCP and third-party tools.
 */
const ARG_KEY = {
  read: 'file_path',
  read_image: 'file_path',
  write: 'file_path',
  edit: 'file_path',
  str_replace_editor: 'path',
  grep: 'path',
  glob: 'path',
  office_render: 'input',
  office_convert: 'input',
  office_recalculate: 'input',
  document_render: 'input',
  document_convert: 'input',
  document_recalculate: 'input',
  terminal_open: 'cwd',
  pwsh: 'workdir',
  bash: 'workdir',
}

/**
 * Extract path-like strings from any argument value (MCP and unknown tools).
 * @param args - parsed tool arguments.
 * @param cwd - resolution base.
 * @param walkStrings - injected walker (keeps this module free of a cycle).
 * @returns `{ path, raw }` candidates, capped.
 */
export function genericCandidates(args, cwd, walkStrings) {
  const out = []
  if (args === null || typeof args !== 'object') return out
  walkStrings(args, (value) => {
    if (out.length >= 50) return
    if (!looksLikePath(value)) return
    if (!wildcardFree(value)) return
    const absolute = normalizePath(value, cwd)
    if (absolute !== undefined) out.push({ path: absolute, raw: value })
  })
  return out
}

/**
 * Whether a grep/glob search root overlaps any protected path. Overlap in
 * either direction means the search could read protected files, so it is denied.
 * @returns `{ rule, root }` or undefined.
 */
export function searchOverlap(args, cwd, compiled) {
  const root = typeof args === 'object' && args !== null && typeof args.path === 'string' && args.path.length > 0
    ? normalizePath(args.path, cwd)
    : normalizePath(cwd)
  if (root === undefined) return undefined
  const rootKey = pathKey(root)
  for (const rule of compiled) {
    if (insideKey(rootKey, rule.key) || insideKey(rule.key, rootKey)) return { rule, root }
  }
  return undefined
}

/**
 * Whether two path arguments would be protected: used by the async canonical
 * check to know which rules to resolve.
 * @param tool - tool name.
 * @returns whether the tool is filesystem-mediated (canonical check useful).
 */
export function usesFilesystemSeam(tool) {
  return tool === 'read' || tool === 'read_image' || tool === 'write' || tool === 'edit'
    || tool === 'apply_patch' || tool === 'str_replace_editor' || tool === 'grep' || tool === 'glob'
    || tool === 'office_render' || tool === 'office_convert' || tool === 'office_recalculate'
    || tool === 'document_render' || tool === 'document_convert' || tool === 'document_recalculate'
    || tool === 'present' || tool === 'terminal_open'
}
