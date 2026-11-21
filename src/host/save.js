/**
 * Persist a candidate config through the profile's config editor. The editor
 * may restart the plugin after a successful write; callers only report what
 * they could observe.
 */
import { isRecord } from './util.js'

const EDIT_TIMEOUT_MS = 2500

/**
 * Save the plugin row's config.
 * @param host - `{ ctx, entry }` of the plugin row's root context.
 * @param candidate - the complete normalized config to persist.
 * @returns `{ ok, pending?, message?, code? }`.
 */
export async function saveConfig(host, candidate) {
  const ctx = host?.ctx
  if (ctx === undefined) {
    return { ok: false, code: 'NO_CONTEXT', message: 'The plugin context is unavailable.' }
  }
  const editor = ctx.get('configEditor')
  if (editor === undefined) {
    return { ok: false, code: 'NO_EDITOR', message: 'This profile cannot save plugin configuration (no config editor).' }
  }
  const entry = host?.entry ?? ctx.fiber?.entry
  if (entry === undefined) {
    return { ok: false, code: 'NO_ENTRY', message: 'This plugin is not mounted from a profile row, so its configuration cannot be saved.' }
  }
  let timer
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => { resolve('timeout') }, EDIT_TIMEOUT_MS)
  })
  try {
    const result = await Promise.race([
      editor.edit(entry, current => ({ ...(isRecord(current) ? current : {}), ...candidate })),
      timeout,
    ])
    if (result === 'timeout') {
      return { ok: true, pending: true, message: 'Saved; the plugin is reloading and the new rules take effect after the reload.' }
    }
    return { ok: true, config: candidate }
  } catch (error) {
    return {
      ok: false,
      code: 'SAVE_FAILED',
      message: error instanceof Error ? error.message : String(error),
    }
  } finally {
    clearTimeout(timer)
  }
}
