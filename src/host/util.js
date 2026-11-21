/**
 * Shared host-side helpers: path normalization, record/string walking, JSON and
 * display formatting. Pure functions only (no Cordis/Dsh context), so they are
 * unit-testable without the running Harness.
 */
import { homedir } from 'node:os'
import { isAbsolute, relative, resolve } from 'node:path'

/** Whether a value is a plain record. */
export function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Clamp an integer into a range, falling back when the value is not usable. */
export function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/** Convert backslashes to forward slashes for comparison and display. */
export function toSlashes(input) {
  return String(input).replace(/\\/g, '/')
}

/** User home directory (used for `~` and env-token expansion). */
export function homeDirectory() {
  return homedir()
}

/**
 * Expand a leading `~`, `$HOME`, `%USERPROFILE%`, `$env:USERPROFILE`, `$env:HOME`
 * token. Other text is returned unchanged.
 */
export function expandHome(input) {
  if (typeof input !== 'string' || input.length === 0) return input
  const home = homeDirectory()
  let value = input
  if (value === '~') return home
  if (value.startsWith('~/') || value.startsWith('~\\')) return home + value.slice(1)
  for (const token of ['$env:USERPROFILE', '$env:HOME', '${HOME}', '$HOME', '%USERPROFILE%', '%HOME%']) {
    if (value.startsWith(token)) {
      const rest = value.slice(token.length)
      if (rest === '' || rest.startsWith('/') || rest.startsWith('\\')) return home + rest
    }
  }
  return value
}

/**
 * Resolve a model/descriptor path into a normalized absolute path.
 * Strips a Windows extended prefix, expands home tokens, resolves against `cwd`,
 * collapses `.`/`..`, and removes a trailing separator except at a drive root.
 * @returns the absolute path, or undefined for an empty/non-string input.
 */
export function normalizePath(input, cwd) {
  if (typeof input !== 'string') return undefined
  let value = input.trim()
  if (value.length === 0) return undefined
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1).trim()
  }
  if (value.length === 0) return undefined
  if (value.startsWith('\\\\?\\')) value = value.slice(4)
  const expanded = expandHome(value)
  const base = typeof cwd === 'string' && cwd.length > 0 ? cwd : process.cwd()
  const absolute = isAbsolute(expanded) ? expanded : resolve(base, expanded)
  const normalized = resolve(absolute)
  if (normalized.length > 3) return normalized.replace(/[\\/]+$/, '')
  return normalized
}

/** Comparison key for a normalized absolute path. Windows is case-insensitive. */
export function pathKey(absolute) {
  const slashes = toSlashes(absolute).replace(/\/+$/, '')
  return process.platform === 'win32' ? slashes.toLowerCase() : slashes
}

/** Whether `child` is `parent` itself or lives under it (boundary aware). */
export function isInside(parent, child) {
  if (typeof parent !== 'string' || typeof child !== 'string') return false
  const parentKey = pathKey(parent)
  const childKey = pathKey(child)
  return childKey === parentKey || childKey.startsWith(parentKey + '/')
}

/** Display a path relative to the session working directory when it is inside it. */
export function displayPath(absolute, cwd) {
  if (typeof absolute !== 'string' || absolute.length === 0) return ''
  if (typeof cwd === 'string' && cwd.length > 0) {
    const rel = relative(cwd, absolute)
    if (rel.length > 0 && !rel.startsWith('..') && !isAbsolute(rel)) return toSlashes(rel)
    if (rel.length === 0) return '.'
  }
  return toSlashes(absolute)
}

/** Truncate text to at most `max` characters, appending a marker. */
export function truncate(text, max) {
  if (typeof text !== 'string') return ''
  if (text.length <= max) return text
  return text.slice(0, Math.max(0, max - 1)) + '…'
}

/** Parse JSON, returning undefined instead of throwing. */
export function safeParseJson(text) {
  if (typeof text !== 'string' || text.length === 0) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * Visit every string found in a JSON-shaped value (depth limited, cycle safe).
 * @param value - value to walk.
 * @param visit - call with each string and its location path.
 * @param options - `{ maxDepth, maxLength }` bounds.
 */
export function walkStrings(value, visit, options = {}) {
  const maxDepth = options.maxDepth ?? 6
  const maxLength = options.maxLength ?? 4000
  const seen = new Set()
  const walk = (node, depth, location) => {
    if (depth > maxDepth) return
    if (typeof node === 'string') {
      visit(node.slice(0, maxLength), location)
      return
    }
    if (Array.isArray(node)) {
      if (seen.has(node)) return
      seen.add(node)
      node.slice(0, 200).forEach((child, index) => walk(child, depth + 1, `${location}[${index}]`))
      return
    }
    if (isRecord(node)) {
      if (seen.has(node)) return
      seen.add(node)
      for (const [key, child] of Object.entries(node)) walk(child, depth + 1, location ? `${location}.${key}` : key)
    }
  }
  walk(value, 0, '')
}

/** Whether a string looks like a filesystem path rather than a word. */
export function looksLikePath(value) {
  if (typeof value !== 'string' || value.length === 0) return false
  if (value.startsWith('~') || value.startsWith('./') || value.startsWith('.\\') || value.startsWith('../') || value.startsWith('..\\')) return true
  if (/^[A-Za-z]:[\\/]/.test(value)) return true
  if (value.startsWith('/') || value.startsWith('\\\\')) return true
  return value.includes('\\') || value.includes('/')
}

/** Current epoch milliseconds. */
export function nowMs() {
  return Date.now()
}
