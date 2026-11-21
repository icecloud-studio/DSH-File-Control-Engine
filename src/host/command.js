/**
 * User-only `/sentinel` command: list, block, unblock and status for the
 * protected-path rules. The model has no tool that can reach this.
 */
import { publicConfig, validateCandidate } from './config.js'
import { compileRules } from './rules.js'
import { saveConfig } from './save.js'
import { pathKey } from './util.js'

/** Render the current rules for a success result. */
function renderRules(config) {
  if (config.protection.rules.length === 0) return 'No protected locations are configured.'
  return [
    `${config.protection.rules.length} protected location(s):`,
    ...config.protection.rules.map((rule, index) => `${index + 1}. ${rule.path}${rule.note ? ` — ${rule.note}` : ''}`),
  ].join('\n')
}

/** Build the next config for a rule change. */
function withRules(state, rules) {
  const current = publicConfig(state.config)
  return validateCandidate({ ...current, protection: { ...current.protection, rules } })
}

async function applyConfig(host, state, next) {
  const saved = await saveConfig(host, next)
  if (saved.ok !== true) return { kind: 'error', text: `Save failed: ${saved.message ?? 'unknown error'}` }
  state.config = next
  state.compiledRules = compileRules(next.protection.rules)
  return { kind: 'success', text: saved.pending === true ? `${saved.message}\n${renderRules(next)}` : renderRules(next) }
}

/**
 * Register the command.
 * @param commandsCtx - context that carries `commands`.
 * @param host - `{ ctx, entry }` of the plugin row's root context.
 * @param state - plugin state (config, compiled rules).
 */
export function registerCommand(commandsCtx, host, state) {
  commandsCtx.effect(() => commandsCtx.commands.register({
    name: 'sentinel',
    description: 'File control engine: list, block or unblock protected file/directory paths',
    input: { hint: 'list | block <absolute path> [--all] | unblock <absolute path> | status' },
    handler: async (invocation) => {
      const raw = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim() : ''
      if (raw.length === 0 || raw === 'status') {
        const config = state.config
        return {
          kind: 'success',
          text: [
            'File control engine',
            `- protection: ${config.protection.mode} (shell: ${config.protection.shellMode})`,
            `- autoOpen: ${config.autoOpen}`,
            `- turn review: ${config.review.revertEnabled ? 'on' : 'off'} (max ${config.review.maxFiles} files, ${config.review.maxFileBytes} bytes each)`,
            `- ${config.protection.rules.length} protected location(s)`,
          ].join('\n'),
        }
      }
      const space = raw.search(/\s/)
      const verb = (space < 0 ? raw : raw.slice(0, space)).toLowerCase()
      const rest = space < 0 ? '' : raw.slice(space).trim()
      if (verb === 'list') return { kind: 'success', text: renderRules(state.config) }
      if (verb === 'block') {
        if (rest.length === 0) return { kind: 'error', text: 'Usage: /sentinel block <absolute path>' }
        try {
          const path = rest.split(/\s+/)[0]
          const existing = state.config.protection.rules.some(rule => pathKey(rule.path) === pathKey(path))
          if (existing) return { kind: 'error', text: `Already protected: ${path}` }
          const next = withRules(state, [...state.config.protection.rules, { path, note: '' }])
          return await applyConfig(host, state, next)
        } catch (error) {
          return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
        }
      }
      if (verb === 'unblock') {
        if (rest.length === 0) return { kind: 'error', text: 'Usage: /sentinel unblock <absolute path>' }
        try {
          const path = rest.split(/\s+/)[0]
          const rules = state.config.protection.rules.filter(rule => pathKey(rule.path) !== pathKey(path))
          if (rules.length === state.config.protection.rules.length) return { kind: 'error', text: `Not protected: ${path}` }
          const next = withRules(state, rules)
          return await applyConfig(host, state, next)
        } catch (error) {
          return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
        }
      }
      return { kind: 'error', text: `Unknown subcommand "${verb}". Use list, block, unblock or status.` }
    },
  }))
}
