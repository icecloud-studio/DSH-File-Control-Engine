/**
 * Plugin configuration: defaults, normalization, validation, and the public
 * shape returned to the browser. Rules are absolute paths (files or
 * directories); everything else is bounded by explicit ranges.
 */
import { isAbsolute } from 'node:path'
import { clampInt, expandHome, isRecord, normalizePath, pathKey } from './util.js'

/** Allowed values for `protection.mode`. */
export const PROTECTION_MODES = ['on', 'off']
/** Allowed values for `protection.shellMode`. */
export const SHELL_MODES = ['scan', 'deny', 'off']
/** Allowed values for `autoOpen`. */
export const AUTO_OPEN_MODES = ['changes', 'always', 'off']

/** Hard cap on configured rules. */
export const MAX_RULES = 100

/** Factory defaults, frozen so no caller mutates a shared object. */
export const DEFAULTS = Object.freeze({
  protection: Object.freeze({ mode: 'on', rules: Object.freeze([]), shellMode: 'scan' }),
  autoOpen: 'changes',
  retentionTurns: 30,
  review: Object.freeze({ revertEnabled: true, maxFiles: 50, maxFileBytes: 524288 }),
})

/**
 * Normalize one raw rule entry. Accepts `"C:\\path"` or `{ path, note }`.
 * @returns a normalized rule, or undefined when the path is missing/relative.
 */
function normalizeRule(entry, warn) {
  const raw = typeof entry === 'string' ? { path: entry } : entry
  if (!isRecord(raw) || typeof raw.path !== 'string' || raw.path.trim().length === 0) {
    warn('dropped a protection rule without a path')
    return undefined
  }
  const trimmed = raw.path.trim()
  if (!isAbsolute(expandHome(trimmed))) {
    warn(`dropped a protection rule that is not an absolute path: ${trimmed}`)
    return undefined
  }
  const absolute = normalizePath(trimmed)
  if (absolute === undefined) return undefined
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 200) : ''
  return { path: absolute, note }
}

/**
 * Normalize the raw plugin config into the internal shape.
 * Invalid enum values fall back to defaults; invalid rules are dropped with a
 * warning; numeric values are clamped. Never throws.
 * @param raw - whatever the Loader passed as the row config.
 * @param warn - warning sink (defaults to a no-op).
 */
export function normalizeConfig(raw, warn = () => {}) {
  const source = isRecord(raw) ? raw : {}
  const protectionRaw = isRecord(source.protection) ? source.protection : {}
  const reviewRaw = isRecord(source.review) ? source.review : {}

  let mode = typeof protectionRaw.mode === 'string' ? protectionRaw.mode : DEFAULTS.protection.mode
  if (!PROTECTION_MODES.includes(mode)) {
    warn(`protection.mode must be one of ${PROTECTION_MODES.join(', ')}; using on`)
    mode = 'on'
  }

  let shellMode = typeof protectionRaw.shellMode === 'string' ? protectionRaw.shellMode : DEFAULTS.protection.shellMode
  if (!SHELL_MODES.includes(shellMode)) {
    warn(`protection.shellMode must be one of ${SHELL_MODES.join(', ')}; using scan`)
    shellMode = 'scan'
  }

  const rules = []
  const seenRules = new Set()
  const ruleList = Array.isArray(protectionRaw.rules) ? protectionRaw.rules : []
  for (const entry of ruleList) {
    const rule = normalizeRule(entry, warn)
    if (rule === undefined) continue
    const key = pathKey(rule.path)
    if (seenRules.has(key)) continue
    if (rules.length >= MAX_RULES) {
      warn(`protection.rules is capped at ${MAX_RULES} entries; extra rules are ignored`)
      break
    }
    seenRules.add(key)
    rules.push(rule)
  }

  let autoOpen = typeof source.autoOpen === 'string' ? source.autoOpen : DEFAULTS.autoOpen
  if (!AUTO_OPEN_MODES.includes(autoOpen)) {
    warn(`autoOpen must be one of ${AUTO_OPEN_MODES.join(', ')}; using changes`)
    autoOpen = 'changes'
  }

  const retentionTurns = clampInt(source.retentionTurns, 1, 200, DEFAULTS.retentionTurns)
  const maxFiles = clampInt(reviewRaw.maxFiles, 1, 500, DEFAULTS.review.maxFiles)
  const maxFileBytes = clampInt(reviewRaw.maxFileBytes, 4096, 8 * 1024 * 1024, DEFAULTS.review.maxFileBytes)
  const revertEnabled = typeof reviewRaw.revertEnabled === 'boolean' ? reviewRaw.revertEnabled : DEFAULTS.review.revertEnabled

  return {
    protection: { mode, rules, shellMode },
    autoOpen,
    retentionTurns,
    review: { revertEnabled, maxFiles, maxFileBytes },
  }
}

/**
 * Validate a candidate config submitted by the settings page or `/sentinel`.
 * Returns the normalized config or throws with a user-facing message.
 * @param raw - candidate config object.
 */
export function validateCandidate(raw) {
  if (!isRecord(raw)) throw new Error('config must be an object')
  const warnings = []
  const config = normalizeConfig(raw, (message) => warnings.push(message))
  if (warnings.length > 0) throw new Error(warnings[0])
  return config
}

/** The config shape safe to return to the browser. */
export function publicConfig(config) {
  return {
    protection: {
      mode: config.protection.mode,
      shellMode: config.protection.shellMode,
      rules: config.protection.rules.map(rule => ({ path: rule.path, note: rule.note })),
    },
    autoOpen: config.autoOpen,
    retentionTurns: config.retentionTurns,
    review: { ...config.review },
  }
}
