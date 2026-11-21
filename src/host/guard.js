/**
 * Protected-path guard. The synchronous `tools.guard` is the monotonic
 * backstop; the async `tools/pre-execute` listener adds canonical (realpath)
 * matching for filesystem-mediated tools and captures revertable mutations.
 */
import {
  MUTATION_TOOLS, SHELL_TOOLS, genericCandidates, literalMatch, matchPath,
  pathArgsForTool, searchOverlap, shellCandidates, usesFilesystemSeam,
} from './rules.js'
import { displayPath, normalizePath, pathKey, truncate, walkStrings } from './util.js'

const NOTICE = 'Every tool and subagent is denied access to this location. Do not retry through another tool (read/search/shell/terminal/MCP), a symlink, a copied or encoded path, or a different spelling. If you need this data, ask the user to unblock it in Settings → File control engine.'

/** Build the model-facing denial reason for one hit. */
function reasonFor(hit) {
  const lines = [
    hit.first ?? `[protected: ${hit.display} is inside a location protected by the user's File control engine policy]`,
    NOTICE,
  ]
  if (hit.kind === 'search') lines.push('The search scope overlaps that location; pass an explicit path that excludes it.')
  if (hit.kind === 'write') lines.push('Writing or editing this location is denied as well.')
  if (hit.kind === 'shell') lines.push('Shell commands are checked by text; do not construct the path indirectly.')
  if (typeof hit.command === 'string' && hit.command.length > 0) lines.push(`Command: ${truncate(hit.command, 160)}`)
  if (typeof hit.rule?.path === 'string' && hit.rule.path.length > 0) {
    lines.push(`Matched rule: ${hit.rule.path}${hit.rule.note ? ` (${hit.rule.note})` : ''}`)
  }
  return lines.join('\n')
}

/** Wrap a hit as a guard/pre-execute denial. */
function denialOf(hit) {
  return {
    reason: reasonFor(hit),
    info: { name: 'ProtectedPathDeniedError', code: 'PROTECTED_PATH', reason: hit.rule?.path ?? '' },
  }
}

/**
 * Install the guard and its pre-execute companion.
 * @param ctx - Host context with `tools`, `fs`, `workingDirectory`, `agents`.
 * @param state - plugin state (config, compiled rules).
 * @param ledger - turn ledger (denial records).
 * @param captureController - capture controller (mutation before-images).
 */
export function createGuard(ctx, state, ledger, captureController) {
  const ruleTargets = new Map()

  const cwdOf = (exec) => {
    const session = exec?.agent?.session
    if (session !== undefined && session !== null) {
      try {
        const cwd = ctx.workingDirectory.get(session)
        if (typeof cwd === 'string' && cwd.length > 0) return cwd
      } catch {
        // Fall back to the deployment default.
      }
    }
    try {
      return ctx.workingDirectory.defaultDirectory ?? process.cwd()
    } catch {
      return process.cwd()
    }
  }

  const recordHit = (exec, hit) => {
    try {
      ledger.recordDenial(exec?.agent?.session, {
        callId: exec?.callId,
        tool: typeof exec?.name === 'string' ? exec.name : 'tool',
        path: hit.path,
        display: hit.display,
        rule: hit.rule?.path ?? '',
      })
    } catch {
      // Audit must never break the denial.
    }
  }

  const canonicalHit = async (exec, rawPaths, cwd) => {
    if (!usesFilesystemSeam(exec.name)) return undefined
    for (const rawPath of rawPaths) {
      const absolute = normalizePath(rawPath, cwd)
      if (absolute === undefined) continue
      let candidate
      try {
        candidate = await ctx.fs.resolve(absolute, { cwd, signal: exec.signal })
      } catch {
        continue
      }
      for (const rule of state.compiledRules) {
        const key = pathKey(rule.path)
        let target = ruleTargets.get(key)
        if (target === undefined) {
          try {
            target = await ctx.fs.resolve(rule.path, { cwd })
          } catch {
            target = undefined
          }
          ruleTargets.set(key, target)
        }
        if (target === undefined) continue
        let contains = false
        try {
          contains = ctx.fs.contains(target, candidate)
        } catch {
          contains = false
        }
        if (contains) {
          return { path: absolute, display: displayPath(absolute, cwd), rule, kind: MUTATION_TOOLS.has(exec.name) ? 'write' : 'read' }
        }
      }
    }
    return undefined
  }

  const evaluateSync = (exec) => {
    const protection = state.config.protection
    if (protection.mode !== 'on' || state.compiledRules.length === 0) return undefined
    const args = exec?.arguments
    const cwd = cwdOf(exec)
    const tool = exec?.name
    if (SHELL_TOOLS.has(tool)) {
      if (protection.shellMode === 'off') return undefined
      const command = typeof args?.command === 'string' ? args.command : ''
      if (protection.shellMode === 'deny') {
        return {
          path: command,
          display: 'shell access',
          command,
          first: '[protected: shell access is denied while protection rules exist]',
          rule: state.compiledRules[0],
          kind: 'shell',
        }
      }
      const literal = literalMatch(command, state.compiledRules)
      if (literal !== undefined) {
        return {
          path: command,
          display: 'this shell command',
          command,
          first: '[protected: this shell command references a protected location]',
          rule: literal,
          kind: 'shell',
        }
      }
      for (const candidate of shellCandidates(command, cwd)) {
        const rule = matchPath(candidate.path, state.compiledRules)
        if (rule !== undefined) {
          return {
            path: candidate.path,
            display: displayPath(candidate.path, cwd),
            command,
            rule,
            kind: 'shell',
          }
        }
      }
      if (typeof args?.workdir === 'string' && args.workdir.length > 0) {
        const absolute = normalizePath(args.workdir, cwd)
        const rule = absolute === undefined ? undefined : matchPath(absolute, state.compiledRules)
        if (rule !== undefined && absolute !== undefined) {
          return { path: absolute, display: displayPath(absolute, cwd), rule, kind: 'shell' }
        }
      }
      return undefined
    }
    if (tool === 'terminal_send') {
      if (protection.shellMode === 'off') return undefined
      const text = typeof args?.text === 'string' ? args.text : ''
      const literal = literalMatch(text, state.compiledRules)
      if (literal !== undefined) {
        return {
          path: text,
          display: 'terminal input',
          command: text,
          first: '[protected: this terminal input references a protected location]',
          rule: literal,
          kind: 'shell',
        }
      }
      for (const candidate of shellCandidates(text, cwd)) {
        const rule = matchPath(candidate.path, state.compiledRules)
        if (rule !== undefined) return { path: candidate.path, display: displayPath(candidate.path, cwd), command: text, rule, kind: 'shell' }
      }
      return undefined
    }
    if (tool === 'grep' || tool === 'glob') {
      const overlap = searchOverlap(args, cwd, state.compiledRules)
      if (overlap !== undefined) {
        return { path: overlap.root, display: displayPath(overlap.root, cwd), rule: overlap.rule, kind: 'search' }
      }
      return undefined
    }
    if (tool === 'terminal_open' && typeof args?.cwd === 'string') {
      const absolute = normalizePath(args.cwd, cwd)
      const rule = absolute === undefined ? undefined : matchPath(absolute, state.compiledRules)
      return rule === undefined || absolute === undefined ? undefined : { path: absolute, display: displayPath(absolute, cwd), rule, kind: 'write' }
    }
    const rawPaths = pathArgsForTool(tool, args)
    for (const rawPath of rawPaths) {
      const absolute = normalizePath(rawPath, cwd)
      if (absolute === undefined) continue
      const rule = matchPath(absolute, state.compiledRules)
      if (rule !== undefined) {
        return {
          path: absolute,
          display: displayPath(absolute, cwd),
          rule,
          kind: MUTATION_TOOLS.has(tool) ? 'write' : 'read',
        }
      }
    }
    // Unknown and MCP tools: scan every string argument for a path-shaped value.
    if (rawPaths.length === 0 && (typeof tool !== 'string' || tool.startsWith('mcp__'))) {
      for (const candidate of genericCandidates(args, cwd, walkStrings)) {
        const rule = matchPath(candidate.path, state.compiledRules)
        if (rule !== undefined) return { path: candidate.path, display: displayPath(candidate.path, cwd), rule, kind: 'read' }
      }
    }
    return undefined
  }

  ctx.effect(() => ctx.tools.guard((exec) => {
    const hit = evaluateSync(exec)
    if (hit === undefined) return undefined
    recordHit(exec, hit)
    return denialOf(hit)
  }))

  ctx.effect(() => ctx.on('tools/pre-execute', async (exec, next) => {
    const hit = evaluateSync(exec)
    if (hit !== undefined) {
      recordHit(exec, hit)
      return { kind: 'deny', ...denialOf(hit) }
    }
    const rawPaths = pathArgsForTool(exec.name, exec.arguments)
    if (rawPaths.length > 0) {
      const canonical = await canonicalHit(exec, rawPaths, cwdOf(exec))
      if (canonical !== undefined) {
        recordHit(exec, canonical)
        return { kind: 'deny', ...denialOf(canonical) }
      }
    }
    if (MUTATION_TOOLS.has(exec.name) && rawPaths.length > 0) {
      try {
        await captureController.captureBefore(exec, rawPaths)
      } catch {
        // Capture is best-effort; it must never block the mutation.
      }
    }
    return next()
  }))
}
