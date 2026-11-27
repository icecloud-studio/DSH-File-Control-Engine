import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Browser-half smoke tests without a DOM:
 *  1. load the module through a fake `window.__ModuleLoader__` and verify the
 *     registrations `apply` contributes;
 *  2. render every exported-by-slot component against a tiny React stub to
 *     catch undefined props/paths in the main render branches.
 */

const captured = {
  module: undefined,
  tab: undefined,
  tabs: [],
  slots: [],
  injectedKeys: [],
  locales: [],
}

const React = {
  createElement: (...args) => ({ args }),
  Fragment: Symbol('Fragment'),
  useState: value => [value, () => {}],
  useEffect: () => {},
  useMemo: factory => factory(),
  useCallback: value => value,
  useRef: value => ({ current: value }),
}

globalThis.window = {
  __ModuleLoader__: {
    load: entry => {
      assert.equal(entry.id, '@local/dsh-file-control-engine')
      captured.module = entry.factory(name => {
        assert.equal(name, 'react')
        return React
      })
    },
  },
}

await import('../client.js')

/** Minimal translate function: returns the key so assertions can look for it. */
function t(key) {
  return key
}

/** Collect every string in a fake element tree. */
function textOf(node) {
  const out = []
  const walk = value => {
    if (value === null || value === undefined) return
    if (typeof value === 'string' || typeof value === 'number') {
      out.push(String(value))
      return
    }
    if (Array.isArray(value)) {
      value.forEach(walk)
      return
    }
    if (typeof value === 'object' && value.args !== undefined) {
      value.args.forEach(walk)
    }
  }
  walk(node)
  return out.join(' ')
}

/** Collect every className found in a fake element tree. */
function classesOf(node) {
  const out = []
  const walk = value => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) {
      value.forEach(walk)
      return
    }
    if (typeof value === 'object' && value.args !== undefined) {
      const props = value.args[1]
      if (props !== null && typeof props === 'object' && typeof props.className === 'string') out.push(props.className)
      value.args.forEach(walk)
    }
  }
  walk(node)
  return out.join(' ')
}

/** Fake Client context that captures every registration. */
function fakeContext() {
  return {
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    locale: {
      register(ns, dicts) {
        captured.locales.push({ ns, languages: Object.keys(dicts) })
        return () => {}
      },
      bind: () => t,
    },
    sidebarRightTabs: {
      register(definition) {
        captured.tabs.push(definition)
        if (captured.tab === undefined) captured.tab = definition
        return () => {}
      },
    },
    sidebarRight: {
      mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
      openTab(kind, options) {
        captured.opened = { kind, options }
      },
    },
    sessions: {
      binding: () => ({ eventSource: { getSnapshot: () => ({ entries: [] }), subscribe: () => () => {} } }),
      list: { subscribe: () => () => {} },
    },
    uiWorkspace: { pickDirectory: async () => null },
    slots: {
      inject(name, callback) {
        captured.injectedKeys.push(name)
        callback()
        return () => {}
      },
      register(options, component) {
        captured.slots.push({ options, component })
        return () => {}
      },
    },
  }
}

test('client module applies the expected registrations', () => {
  assert.notEqual(captured.module, undefined)
  captured.module.apply(fakeContext())

  const mainTab = captured.tabs.find(tab => tab.kind === 'file-control-engine')
  const fileTab = captured.tabs.find(tab => tab.kind === 'file-control-file')
  assert.equal(mainTab.id, '@local/dsh-file-control-engine')
  assert.equal(mainTab.kind, 'file-control-engine')
  assert.equal(mainTab.guide.length, 1)
  assert.equal(typeof mainTab.title, 'function')
  assert.equal(fileTab.id, '@local/dsh-file-control-engine:file')
  assert.equal(fileTab.kind, 'file-control-file')

  const paneSlots = captured.slots.filter(entry => entry.options.name === 'sidebar.right.pane.tab').map(entry => entry.options)
  assert.ok(paneSlots.some(entry => entry.key === '@local/dsh-file-control-engine'))
  assert.ok(paneSlots.some(entry => entry.key === '@local/dsh-file-control-engine:file'))
  const byName = new Map(captured.slots.map(entry => [entry.options.name, entry.options]))
  assert.equal(byName.get('conversation.chat.turnTail').id, '@local/dsh-file-control-engine')
  assert.equal(byName.get('settings.section').id, 'file-control-engine')
  assert.equal(typeof byName.get('settings.section').label, 'function')
  assert.equal(byName.get('settings.section.icon').id, 'file-control-engine')
  assert.equal(byName.get('plugins.row.config').key, '@local/dsh-file-control-engine#file-control-engine')
  assert.ok(captured.injectedKeys.includes('sidebar.right.pane.tab'))
  assert.ok(captured.injectedKeys.includes('conversation.chat.turnTail'))
  assert.ok(captured.injectedKeys.includes('settings.section'))
  assert.ok(captured.injectedKeys.includes('settings.section.icon'))
  assert.ok(captured.injectedKeys.includes('plugins.row.config'))
  assert.deepEqual(captured.locales[0].languages.sort(), ['en', 'zh'])
})

test('the plugin-row summary view renders the settings one-liner', () => {
  const summary = captured.module.__test.PluginRowSettings({ view: 'summary', t })
  assert.match(textOf(summary), /settings\.summary/)
})

test('registered components render their main branches without throwing', () => {
  const api = captured.module.__test
  assert.equal(typeof api, 'object')

  // Panel body: no data yet, so the head + loading state must render.
  const panelTree = api.PanelBody({
    sessionId: 's1',
    t,
    useTabInfo: () => ({ tab: { navigation: { params: { turn: 1 }, revision: 0 } } }),
  })
  assert.match(textOf(panelTree), /panel\.title/)
  assert.match(textOf(panelTree), /panel\.loading/)

  const fileTree = api.FilePanel({
    sessionId: 's1',
    t,
    useTabInfo: () => ({ tab: { navigation: { params: { turn: 1, index: 0 } } } }),
  })
  assert.match(textOf(fileTree), /fileTab\.title/)
  assert.match(textOf(fileTree), /fileTab\.loading/)

  const merged = api.buildMergedRows('a\nb\nc\n', {
    hunks: [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: ['-b', '+B'] }],
  }, 100)
  assert.deepEqual(merged.rows.map(row => row.type), ['same', 'change', 'same'])
  assert.equal(merged.rows[1].left.text, 'b')
  assert.equal(merged.rows[1].right.text, 'B')
  assert.equal(merged.rows[2].left.no, 3)
  const inline = api.inlineMergedRows(merged.rows)
  assert.deepEqual(inline.map(line => line.type), ['same', 'del', 'add', 'same'])
  assert.deepEqual(inline.map(line => line.prefix), [' ', '-', '+', ' '])

  const contextual = api.buildMergedRows('a\nb\nc\nD\ne\n', {
    hunks: [{ oldStart: 3, oldLines: 2, newStart: 3, newLines: 2, lines: [' c', '-d', '+D'] }],
  }, 100)
  assert.deepEqual(contextual.rows.map(row => row.type), ['same', 'same', 'same', 'change', 'same'])
  assert.equal(contextual.rows[3].right.text, 'D')

  // Turn-tail summary counts distinct merged files, not raw tool touches.
  assert.deepEqual(api.summaryCountsOf({ reads: 4, writes: 10, deletes: 0, changedFiles: 7, readFiles: 0 }), { changed: 7, read: 0 })
  assert.deepEqual(api.summaryCountsOf({ reads: 3, writes: 2, deletes: 1 }), { changed: 3, read: 3 })

  const fileRow = api.FileRow({
    file: { path: 'E:\\work\\a.ts', display: 'a.ts', changed: true, index: 0, mark: 'M', added: 1, deleted: 1 },
    sessionId: 's1',
    turn: 1,
    t,
    showCounts: true,
    review: {
      fileActionsAvailable: true,
      fileDecisions: [{ path: 'E:\\work\\a.ts', display: 'a.ts', decision: 'pending', revertible: true }],
    },
    onFileAction: () => {},
    busy: false,
  })
  assert.match(textOf(fileRow), /review\.fileKeep/)
  assert.match(textOf(fileRow), /review\.fileRevert/)

  // Diff: unified hunks keep their header and add/delete classes.
  const diffTree = api.DiffView({
    t,
    diff: {
      kind: 'text',
      path: 'a.ts',
      display: 'a.ts',
      before: true,
      after: true,
      coarse: false,
      hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-old', '+new', ' same'] }],
    },
  })
  const diffText = textOf(diffTree)
  const diffClasses = classesOf(diffTree)
  assert.match(diffText, /@@ -1,1 \+1,1 @@/)
  assert.match(diffClasses, /fce-line-add/)
  assert.match(diffClasses, /fce-line-del/)
  assert.match(diffClasses, /fce-hunk/)

  // Review bar: pending and available shows both actions.
  const reviewTree = api.ReviewBar({
    sessionId: 's1',
    turn: 1,
    t,
    onChanged: () => {},
    review: {
      status: 'pending',
      available: true,
      capturedCount: 1,
      plan: [{ path: 'a.ts', display: 'a.ts', action: 'restore' }],
      conflicts: [],
      nonRevertible: [],
      skipped: [],
    },
  })
  const reviewText = textOf(reviewTree)
  assert.match(reviewText, /review\.keep/)
  assert.match(reviewText, /review\.revert/)
  assert.match(reviewText, /review\.keepHint/)

  // Without a before-image keep stays available, but revert must not be
  // offered even when an older Host still reports `available: true`.
  const keepOnlyTree = api.ReviewBar({
    sessionId: 's1',
    turn: 1,
    t,
    onChanged: () => {},
    review: {
      status: 'pending',
      available: true,
      capturedCount: 0,
      plan: [],
      conflicts: [],
      reason: 'nothing-captured',
      nonRevertible: [{ path: 'x.ts', display: 'x.ts', reason: 'shell-or-external' }],
      skipped: [],
    },
  })
  const keepOnlyText = textOf(keepOnlyTree)
  assert.match(keepOnlyText, /review\.keep/)
  assert.doesNotMatch(keepOnlyText, /review\.revert/)
  assert.match(keepOnlyText, /review\.unavailable/)
  assert.match(keepOnlyText, /review\.nonRevertible/)

  // Settings page: its loading branch renders before config data arrives.
  const settingsTree = api.SettingsPage({ t, pickDirectory: async () => null })
  assert.match(textOf(settingsTree), /panel\.loading/)

  // Turn-tail chip is intentionally empty before its catalog read resolves.
  assert.equal(api.TurnTailChip({ sessionId: 's1', turn: { turn: 1 }, t, openPanel: () => {} }), null)
})

test('the automatic-opening controller opens the panel on a live turn/end', async () => {
  const sessionId = 'auto-session'
  const capturedOpen = []
  const listeners = []
  let snapshot = { entries: [] }
  const eventSource = {
    getSnapshot: () => snapshot,
    subscribe: listener => { listeners.push(listener); return () => {} },
  }
  const ctx = {
    effect(callback) {
      const dispose = callback()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    locale: { register: () => () => {}, bind: () => t },
    sidebarRightTabs: { register: () => () => {} },
    sidebarRight: {
      mounted: { getSnapshot: () => sessionId, subscribe: () => () => {} },
      openTab(kind, options) { capturedOpen.push({ kind, options }) },
    },
    sessions: {
      binding: id => (id === sessionId ? { eventSource } : undefined),
      list: { subscribe: () => () => {} },
    },
    uiWorkspace: { pickDirectory: async () => null },
    slots: { inject: () => () => {}, register: () => () => {} },
  }
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    sessionId,
    latestTurn: 1,
    turns: [{ turn: 1, ended: true, reads: 1, writes: 2, deletes: 0, searches: 0, shell: 0, denied: 0, changed: true }],
    policy: { autoOpen: 'changes' },
  }), { status: 200, headers: { 'content-type': 'application/json' } })
  try {
    captured.module.apply(ctx)
    snapshot = {
      entries: [{ type: 'event', event: { type: 'turn/end', seq: 5, data: { turn: 1 } } }],
    }
    for (const listener of listeners) listener()
    for (let tick = 0; tick < 5; tick += 1) await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(capturedOpen.length, 1)
    assert.equal(capturedOpen[0].kind, 'file-control-engine')
    assert.deepEqual(capturedOpen[0].options, { params: { turn: 1 } })
  } finally {
    globalThis.fetch = originalFetch
  }
})
