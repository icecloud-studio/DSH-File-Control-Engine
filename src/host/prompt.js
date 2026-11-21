/**
 * System-prompt section describing active protection rules and the
 * do-not-bypass policy. Only present while rules exist.
 */
import { shellPolicyText } from './prompt-text.js'

/**
 * Install the dynamic prompt section.
 * @param ctx - Host context with `systemPrompt`.
 * @param state - plugin state (config).
 */
export function installPrompt(ctx, state) {
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'file-control-engine',
    order: 500,
    interpolate: false,
    text: () => {
      const protection = state.config.protection
      if (protection.mode !== 'on' || protection.rules.length === 0) return ''
      const lines = [
        '## File protection (File control engine)',
        'The user has protected these locations from tool access:',
        ...protection.rules.map(rule => `- ${rule.path}${rule.note ? ` (${rule.note})` : ''}`),
        shellPolicyText(protection.shellMode),
        'Every tool and subagent is denied access to these locations. Do not attempt to bypass this policy through another tool, a shell command, a symlink, a copied or encoded path, a different spelling, or a subagent. If you need this data, ask the user to unblock the location in Settings → File control engine.',
      ]
      return lines.join('\n')
    },
  }))
}
