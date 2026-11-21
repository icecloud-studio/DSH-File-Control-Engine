/**
 * File control engine — Host half.
 *
 * Records per-turn file activity from the durable session log, serves it to the
 * Web client over authenticated routes, guards user-protected paths at the tool
 * layer, and keeps the newest finished turn's captured before-images for a
 * user-confirmed keep/revert review.
 */
import { compileRules } from './src/host/rules.js'
import { normalizeConfig } from './src/host/config.js'
import { createLedger } from './src/host/ledger.js'
import { createCapture } from './src/host/capture.js'
import { createGuard } from './src/host/guard.js'
import { installPrompt } from './src/host/prompt.js'
import { registerRoutes } from './src/host/routes.js'
import { registerCommand } from './src/host/command.js'
import { createHistory } from './src/host/history.js'

/** Loader identity. */
export const name = 'file-control-engine'

/** Services the Host half cannot run without. */
export const inject = ['tools', 'fs', 'workingDirectory', 'systemPrompt', 'sessions', 'agents']

/**
 * Mount the Host half.
 * @param ctx - Host context.
 * @param rawConfig - the row's config object (unvalidated JSON).
 */
export function apply(ctx, rawConfig) {
  const warn = (message) => {
    try {
      ctx.logger?.warn?.(message)
    } catch {
      // Diagnostics must never break plugin activation.
    }
  }
  const config = normalizeConfig(rawConfig, warn)
  const state = { config, compiledRules: compileRules(config.protection.rules) }
  // `ctx.inject()` callbacks run in a nested fiber, so the profile row entry is
  // captured here, on the plugin's root context, and handed to the savers.
  const host = { ctx, entry: ctx.fiber?.entry }

  const ledger = createLedger(ctx, state)
  ctx.effect(() => () => ledger.dispose())
  const capture = createCapture(ctx, state, ledger)
  ledger.onTurnEnd((session, record) => capture.onTurnEnd(session, record))
  const history = createHistory(ctx, state, ledger)
  ledger.onTurnEnd((session, record) => {
    try {
      void history.persistTurn(session, record).catch((error) => {
        warn(`file-control-engine: history save failed: ${error instanceof Error ? error.message : String(error)}`)
      })
    } catch (error) {
      warn(`file-control-engine: history save failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  })
  ledger.onSessionEvent()
  createGuard(ctx, state, ledger, capture)
  installPrompt(ctx, state)

  ctx.inject(['connection'], (connectionCtx) => {
    registerRoutes(connectionCtx, host, state, ledger, capture, history)
  })
  ctx.inject(['commands'], (commandsCtx) => {
    registerCommand(commandsCtx, host, state)
  })

  // Rebuild the ledger for sessions that are already live when a reload mounts
  // this plugin (linked-directory development and config reloads).
  try {
    for (const session of ctx.sessions.list()) ledger.ensure(session)
  } catch (error) {
    warn(`file-control-engine: initial replay failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}
