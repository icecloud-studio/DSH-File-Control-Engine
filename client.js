/**
 * File control engine — browser half.
 *
 * Loaded by the DSH Web module loader. Registers the locale dictionaries, the
 * right-Sidebar tab type (with a guide entry), the turn-tail chip, the settings
 * page, and the automatic-open controller. This file must stay self-contained:
 * the loader provides `react` only, so no Harness client package is imported.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-file-control-engine',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PACKAGE = '@local/dsh-file-control-engine'
    const KIND = 'file-control-engine'
    const FILE_KIND = 'file-control-file'
    const NS = 'fileControl'
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    /* ------------------------------------------------------------------ */
    /* Dictionaries                                                        */
    /* ------------------------------------------------------------------ */

    const DICT = {
      en: {
        'tab.title': 'Turn files',
        'guide.title': 'File control engine',
        'guide.description': 'Files this turn read, changed, added or deleted, with a Git-style diff.',
        'chip.summary': '{changed} changed · {read} read · view',
        'chip.changed': '{count} changed',
        'chip.read': '{count} read',
        'panel.title': 'File control engine',
        'panel.turn': 'Turn {turn}',
        'panel.turnOption': 'Turn {turn} · {changed} changed · {read} read',
        'panel.refresh': 'Refresh',
        'panel.loading': 'Loading…',
        'panel.error': 'Could not load: {message}',
        'panel.retry': 'Retry',
        'panel.empty': 'No file activity was recorded for this turn.',
        'panel.emptyReads': 'No reads recorded.',
        'panel.noTurns': 'This session has no recorded turns yet.',
        'panel.changed': 'Changed files',
        'panel.read': 'Read files',
        'panel.searches': 'Searches',
        'panel.shell': 'Shell',
        'panel.blocked': 'Blocked',
        'panel.others': 'Other access',
        'panel.countChanged': '{count} changed',
        'panel.countRead': '{count} read',
        'panel.countBlocked': '{count} blocked',
        'panel.running': 'Turn {turn} · in progress',
        'panel.runningNote': 'This turn is still running. Reads and tool activity are live; the diff and change summary become available when the turn ends.',
        'panel.pendingTag': 'pending',
        'panel.selfDiffTag': 'self',
        'panel.noSummaryTag': 'no diff',
        'panel.noDiffHistory': 'No comparison is available for this turn (DSH keeps workspace comparisons in memory, so they are unavailable after a restart).',
        'panel.settingsHint': 'Protected paths and options live in Settings → File control engine, or under Plugins → this bundle → the file-control-engine row → Configure.',
        'panel.openFileHint': 'Double-click a file with a diff to open the whole file and its diff in a separate sidebar tab.',
        'fileTab.title': 'File & diff',
        'fileTab.loading': 'Loading file…',
        'fileTab.loadError': 'Could not load the file: {message}',
        'fileTab.missing': 'This file no longer exists (it may have been deleted after the turn).',
        'fileTab.binary': 'Binary file; no text preview.',
        'fileTab.oversized': 'File exceeds the preview limit ({size} bytes, limit {limit}).',
        'fileTab.content': 'File content',
        'fileTab.diff': 'Changes from this turn',
        'fileTab.before': 'Before',
        'fileTab.after': 'After (current)',
        'fileTab.truncated': 'Preview truncated at {limit} lines; raise ui.maxFileLines to see more.',
        'fileTab.noDiff': 'No comparison is available for this file.',
        'panel.readTag': 'read',
        'panel.diffUnavailable': 'The comparison for this file is no longer available.',
        'panel.diffBinary': 'Binary file: no text comparison.',
        'panel.diffOversized': 'File is too large for a comparison.',
        'panel.diffCoarse': 'Line-by-line comparison was unavailable; the whole file is shown as replaced.',
        'panel.shellWarning': 'Shell commands may access files that cannot be tracked individually.',
        'panel.blockedNote': 'Denied before the tool ran.',
        'panel.guardOff': 'The protected-path guard is off; this panel is showing activity only.',
        'panel.rule': 'Rule: {rule}',
        'panel.degraded.no-workspace-changes': 'Workspace comparisons are not mounted; only file-tool activity is shown.',
        'panel.degraded.no-changes-event': 'No workspace-change announcement for this turn; only file-tool activity is shown.',
        'panel.degraded.changes-unavailable': 'The workspace comparison was not retained; only file-tool activity is shown.',
        'panel.degraded.truncated': 'The ledger for this turn was truncated.',
        'panel.degraded.from-history': 'Loaded from persisted history.',
        'panel.degraded.diffs-dropped': 'The persisted comparison exceeded a size limit.',
        'panel.degraded.captures-trimmed': 'Some before-images were trimmed by limits.',
        'panel.degraded.history-too-large': 'Some persisted data was omitted by limits.',
        'panel.truncated': 'Some entries were truncated.',
        'panel.more': 'Show more ({count})',
        'panel.pattern': 'pattern',
        'panel.scope': 'scope',
        'panel.tool': 'tool',
        'review.title': 'This turn review',
        'review.keep': 'Keep changes',
        'review.revert': 'Revert this turn',
        'review.fileKeep': 'Keep file',
        'review.fileRevert': 'Revert file',
        'review.fileKept': 'Kept',
        'review.fileReverted': 'Reverted',
        'review.fileFailed': 'Failed',
        'review.fileNotRevertible': 'Not revertible',
        'review.fileActionFailed': 'File action failed: {message}',
        'review.keepHint': 'Keep only marks the turn reviewed and touches no files. Revert restores or deletes files.',
        'review.unavailable': 'Revert is unavailable: {reason}',
        'review.reason.no-finished-turn': 'this session has no finished turn.',
        'review.reason.not-latest-turn': 'only the newest finished turn can be reverted.',
        'review.reason.session-running': 'the session is still running.',
        'review.reason.nothing-captured': 'no revertible text was captured.',
        'review.reason.already-kept': 'this turn was already kept.',
        'review.reason.already-reverted': 'this turn was already reverted.',
        'review.reason.already-partial': 'a previous revert only partially succeeded.',
        'review.confirmTitle': 'Revert the files of this turn?',
        'review.confirmBody': 'These files will be restored to their content at the start of the turn (files created by the turn are deleted). This cannot be undone.',
        'review.restore': 'restore',
        'review.delete': 'delete',
        'review.nonRevertible': 'Not revertible',
        'review.conflicts': 'Conflicts (the revert would be refused)',
        'review.confirm': 'Revert now',
        'review.cancel': 'Cancel',
        'review.emptyPlan': 'There is nothing to revert in this turn.',
        'review.applying': 'Reverting…',
        'review.kept': 'Kept',
        'review.reverted': 'Reverted',
        'review.partial': 'Partially reverted',
        'review.resultOk': 'Reverted: {ok}',
        'review.resultFailed': 'Failed: {failed}',
        'review.previewFailed': 'Could not prepare the revert: {message}',
        'review.revertFailed': 'Revert failed: {message}',
        'review.skipped': 'Skipped: {count}',
        'review.reason.shell-or-external': 'shell, another plugin, or a change the plugin did not capture',
        'review.reason.binary': 'binary file',
        'review.reason.oversized': 'file too large',
        'review.reason.capture-failed': 'the before-image could not be captured',
        'review.reason.capture-limit': 'the per-turn capture limit was reached',
        'review.reason.skip-binary': 'binary file',
        'review.reason.skip-large': 'file too large',
        'review.reason.skip-failed': 'capture failed',
        'review.reason.skip-limit': 'capture limit reached',
        'review.reason.skip-memory': 'before-image memory cap reached',
        'review.reason.history-without-captures': 'persisted without before-images',
        'review.reason.skip-directory': 'not a regular file',
        'review.reason.created-then-deleted': 'created and deleted within the turn',
        'review.reason.missing': 'the file is missing now',
        'review.reason.recreated-after-turn': 'the file was recreated after the turn',
        'review.reason.changed-after-turn': 'the file changed after the turn ended',
        'review.reason.unknown-after-state': 'the post-turn state is unknown',
        'review.reason.protected': 'the path is protected',
        'settings.title': 'File control engine',
        'settings.summary': 'The turn file panel, protected paths, automatic opening and the turn-end review.',
        'settings.description': 'Protected paths, automatic opening, and the turn-end review. Rules are absolute file or directory paths.',
        'settings.rules': 'Protected paths',
        'settings.addPath': 'Absolute path',
        'settings.note': 'Note (optional)',
        'settings.add': 'Add',
        'settings.browse': 'Choose directory…',
        'settings.remove': 'Remove',
        'settings.empty': 'No protected paths. The guard allows every tool until a rule is added.',
        'settings.mode': 'Guard',
        'settings.modeOn': 'On',
        'settings.modeOff': 'Off',
        'settings.shellMode': 'Shell policy',
        'settings.shellScan': 'Scan command text',
        'settings.shellDeny': 'Deny all shell',
        'settings.shellOff': 'Do not check shell',
        'settings.autoOpen': 'Open the panel automatically',
        'settings.autoChanges': 'When files changed',
        'settings.autoAlways': 'On any file activity',
        'settings.autoOff': 'Never',
        'settings.revertEnabled': 'Offer keep/revert at the end of a turn',
        'settings.maxFiles': 'Revert file limit per turn',
        'settings.maxFileBytes': 'Revert size limit per file (bytes)',
        'settings.limits': 'Memory, review and interface limits',
        'settings.retentionTurns': 'Turn records kept in memory',
        'settings.retainTurns': 'Turns whose before-images stay in memory',
        'settings.maxMemoryBytes': 'Before-image memory cap per session (bytes)',
        'settings.maxOpenDiffs': 'Diffs open at the same time',
        'settings.previewMaxFileBytes': 'Whole-file preview size cap (bytes)',
        'settings.previewMaxFileLines': 'Whole-file preview line cap',
        'settings.selfDiff': 'Compute a diff from the before-image when the workspace did not record the file',
        'settings.maxSelfDiffLines': 'Self-computed diff line cap',
        'settings.history': 'Persisted history (restart playback)',
        'settings.historyMode': 'History mode',
        'settings.historyOff': 'Off',
        'settings.historyDiffs': 'Diffs only',
        'settings.historyFull': 'Diffs + before-images (allows revert)',
        'settings.historyTurns': 'Finished turns kept on disk',
        'settings.historyMaxFiles': 'Files per persisted turn',
        'settings.historyMaxFileBytes': 'Persisted before-image size cap (bytes)',
        'settings.historyMaxDiffBytes': 'Persisted diff size cap (bytes)',
        'settings.historyMaxTurnBytes': 'Persisted turn size cap (bytes)',
        'settings.historyMaxSessionBytes': 'Persisted session size cap (bytes)',
        'settings.historyHint': 'History is stored under $DSH_HOME/state/file-control-engine/history. "Full" writes file contents so a restart can still revert; lower the caps or choose "Diffs only"/"Off" to reduce disk use.',
        'settings.save': 'Save',
        'settings.saving': 'Saving…',
        'settings.saved': 'Saved.',
        'settings.savedReload': 'Saved; the plugin is reloading and the new rules apply after it returns.',
        'settings.error': 'Could not save: {message}',
        'settings.loadError': 'Could not load the configuration: {message}',
        'settings.invalidPath': 'Use an absolute path.',
        'settings.duplicate': 'This path is already protected.',
        'settings.tooMany': 'At most 100 protected paths.',
        'settings.hint': 'Saving writes this plugin row in the profile configuration. A running turn is not modified.',
        'common.none': 'None',
      },
      zh: {
        'tab.title': '本轮文件',
        'guide.title': '文件管控引擎',
        'guide.description': '本轮读取、修改、新增、删除的文件与 Git 风格 diff。',
        'chip.summary': '改 {changed} · 读 {read} · 查看',
        'chip.changed': '改 {count}',
        'chip.read': '读 {count}',
        'panel.title': '文件管控引擎',
        'panel.turn': '第 {turn} 轮',
        'panel.turnOption': '第 {turn} 轮 · 改 {changed} · 读 {read}',
        'panel.refresh': '刷新',
        'panel.loading': '加载中…',
        'panel.error': '无法加载：{message}',
        'panel.retry': '重试',
        'panel.empty': '本轮没有记录到文件访问。',
        'panel.emptyReads': '没有读取记录。',
        'panel.noTurns': '该会话还没有记录到回合。',
        'panel.changed': '改动文件',
        'panel.read': '读取文件',
        'panel.searches': '搜索',
        'panel.shell': 'Shell',
        'panel.blocked': '被拦截',
        'panel.others': '其它访问',
        'panel.countChanged': '改 {count}',
        'panel.countRead': '读 {count}',
        'panel.countBlocked': '拦截 {count}',
        'panel.running': '第 {turn} 轮 · 进行中',
        'panel.runningNote': '本轮仍在进行中：读取与工具足迹实时可见，diff 与改动摘要会在本轮结束后生成。',
        'panel.pendingTag': '待摘要',
        'panel.selfDiffTag': '自算',
        'panel.noSummaryTag': '无 diff',
        'panel.noDiffHistory': '本轮没有可用的差异数据（DSH 的工作区比较保存在内存中，重启后不可用）。',
        'panel.settingsHint': '受保护路径与选项在「设置 → 文件管控引擎」，或「插件 → 本插件 → file-control-engine 行 → 配置」中维护。',
        'panel.openFileHint': '双击带 diff 的文件，在独立侧栏标签中打开完整文件并查看改动。',
        'fileTab.title': '文件与 diff',
        'fileTab.loading': '正在加载文件…',
        'fileTab.loadError': '无法加载文件：{message}',
        'fileTab.missing': '文件已不存在（可能在回合结束后被删除）。',
        'fileTab.binary': '二进制文件，不显示文本预览。',
        'fileTab.oversized': '文件超过预览上限（{size} 字节，上限 {limit}）。',
        'fileTab.content': '文件内容',
        'fileTab.diff': '本轮改动',
        'fileTab.before': '修改前',
        'fileTab.after': '修改后（当前）',
        'fileTab.truncated': '预览已截断为 {limit} 行；可调高 ui.maxFileLines 查看更多。',
        'fileTab.noDiff': '该文件没有可用的差异对比。',
        'panel.readTag': '读取',
        'panel.diffUnavailable': '该文件的差异数据已不可用。',
        'panel.diffBinary': '二进制文件，无法显示文本 diff。',
        'panel.diffOversized': '文件过大，无法显示 diff。',
        'panel.diffCoarse': '逐行比较不可用，按整文件替换展示。',
        'panel.shellWarning': 'Shell 命令可能访问了无法逐文件追踪的内容。',
        'panel.blockedNote': '调用在工具执行前被拒绝。',
        'panel.guardOff': '受保护路径守卫已关闭，当前面板仅展示访问记录。',
        'panel.rule': '规则：{rule}',
        'panel.degraded.no-workspace-changes': '未装配工作区改动服务，仅显示文件工具足迹。',
        'panel.degraded.no-changes-event': '本轮没有工作区改动公告，仅显示文件工具足迹。',
        'panel.degraded.changes-unavailable': '本轮的工作区改动记录未保留，仅显示文件工具足迹。',
        'panel.degraded.truncated': '本轮账本已截断。',
        'panel.degraded.from-history': '来自落盘历史。',
        'panel.degraded.diffs-dropped': 'diff 超过上限，未落盘。',
        'panel.degraded.captures-trimmed': '部分前像因上限被裁剪。',
        'panel.degraded.history-too-large': '历史数据超过上限，部分内容省略。',
        'panel.truncated': '部分记录已截断。',
        'panel.more': '显示更多（{count}）',
        'panel.pattern': '模式',
        'panel.scope': '范围',
        'panel.tool': '工具',
        'review.title': '本轮审查',
        'review.keep': '保留修改',
        'review.revert': '撤销本轮修改',
        'review.fileKeep': '保留此文件',
        'review.fileRevert': '撤销此文件',
        'review.fileKept': '已保留',
        'review.fileReverted': '已撤销',
        'review.fileFailed': '处理失败',
        'review.fileNotRevertible': '此文件不可撤销',
        'review.fileActionFailed': '文件操作失败：{message}',
        'review.keepHint': '「保留修改」只标记为已审查，不改动任何文件；「撤销本轮修改」会实际恢复或删除文件。',
        'review.unavailable': '无法撤销：{reason}',
        'review.reason.no-finished-turn': '该会话还没有已结束的回合。',
        'review.reason.not-latest-turn': '只有最新的已结束回合可以撤销。',
        'review.reason.session-running': '会话仍在运行。',
        'review.reason.nothing-captured': '没有捕获到可撤销的文本。',
        'review.reason.already-kept': '本轮已标记为保留。',
        'review.reason.already-reverted': '本轮已撤销。',
        'review.reason.already-partial': '上次撤销只部分成功。',
        'review.confirmTitle': '撤销本轮的修改？',
        'review.confirmBody': '这些文件将恢复到本轮开始时的内容（本轮新建的文件会被删除）。此操作不可再撤销。',
        'review.restore': '恢复',
        'review.delete': '删除',
        'review.nonRevertible': '不可撤销',
        'review.conflicts': '冲突（将拒绝撤销）',
        'review.confirm': '确认撤销',
        'review.cancel': '取消',
        'review.emptyPlan': '本轮没有可撤销的文件。',
        'review.applying': '正在撤销…',
        'review.kept': '已保留',
        'review.reverted': '已撤销',
        'review.partial': '部分撤销',
        'review.resultOk': '已恢复 {ok} 个文件',
        'review.resultFailed': '失败 {failed} 个',
        'review.previewFailed': '无法准备撤销：{message}',
        'review.revertFailed': '撤销失败：{message}',
        'review.skipped': '跳过 {count} 个',
        'review.reason.shell-or-external': 'shell、其他插件或插件未捕获的改动',
        'review.reason.binary': '二进制文件',
        'review.reason.oversized': '文件过大',
        'review.reason.capture-failed': '无法捕获前像',
        'review.reason.capture-limit': '达到单轮捕获上限',
        'review.reason.skip-binary': '二进制文件',
        'review.reason.skip-large': '文件过大',
        'review.reason.skip-failed': '捕获失败',
        'review.reason.skip-limit': '达到捕获上限',
        'review.reason.skip-memory': '达到前像内存上限',
        'review.reason.history-without-captures': '落盘历史不含前像',
        'review.reason.skip-directory': '不是普通文件',
        'review.reason.created-then-deleted': '本轮内创建后又删除',
        'review.reason.missing': '文件当前不存在',
        'review.reason.recreated-after-turn': '回合结束后文件被重新创建',
        'review.reason.changed-after-turn': '回合结束后文件又被修改',
        'review.reason.unknown-after-state': '回合结束后的状态未知',
        'review.reason.protected': '路径受保护',
        'settings.title': '文件管控引擎',
        'settings.summary': '回合文件面板、受保护路径、自动打开与轮末审查。',
        'settings.description': '受保护路径、自动打开与轮末审查。规则使用绝对文件或目录路径。',
        'settings.rules': '受保护路径',
        'settings.addPath': '绝对路径',
        'settings.note': '备注（可选）',
        'settings.add': '添加',
        'settings.browse': '选择目录…',
        'settings.remove': '移除',
        'settings.empty': '还没有受保护路径。添加规则前守卫不会拦截任何工具。',
        'settings.mode': '守卫',
        'settings.modeOn': '开启',
        'settings.modeOff': '关闭',
        'settings.shellMode': 'Shell 策略',
        'settings.shellScan': '扫描命令文本',
        'settings.shellDeny': '拒绝全部 shell',
        'settings.shellOff': '不检查 shell',
        'settings.autoOpen': '自动打开面板',
        'settings.autoChanges': '有文件改动时',
        'settings.autoAlways': '任何文件访问时',
        'settings.autoOff': '从不',
        'settings.revertEnabled': '轮末提供保留/撤销',
        'settings.maxFiles': '单轮撤销文件上限',
        'settings.maxFileBytes': '单文件撤销大小上限（字节）',
        'settings.limits': '内存、审查与界面上限',
        'settings.retentionTurns': '内存中保留的回合记录数',
        'settings.retainTurns': '内存中保留前像的回合数',
        'settings.maxMemoryBytes': '每会话前像内存上限（字节）',
        'settings.maxOpenDiffs': '同时展开的 diff 数量',
        'settings.previewMaxFileBytes': '整文件预览大小上限（字节）',
        'settings.previewMaxFileLines': '整文件预览行数上限',
        'settings.selfDiff': '工作区未记录的文件用前像自行补算 diff',
        'settings.maxSelfDiffLines': '自行补算 diff 的行数上限',
        'settings.history': '落盘历史（重启后回放）',
        'settings.historyMode': '历史模式',
        'settings.historyOff': '关闭',
        'settings.historyDiffs': '仅 diff',
        'settings.historyFull': 'diff + 前像（可撤销）',
        'settings.historyTurns': '磁盘保留回合数',
        'settings.historyMaxFiles': '每轮落盘文件数',
        'settings.historyMaxFileBytes': '落盘前像单文件上限（字节）',
        'settings.historyMaxDiffBytes': '单个 diff 上限（字节）',
        'settings.historyMaxTurnBytes': '单轮落盘上限（字节）',
        'settings.historyMaxSessionBytes': '每会话落盘上限（字节）',
        'settings.historyHint': '历史保存在 $DSH_HOME/state/file-control-engine/history；「diff + 前像」会把修改前文件内容写入磁盘，以便重启后撤销。可用下方的上限或切换为「仅 diff」「关闭」控制磁盘占用。',
        'settings.save': '保存',
        'settings.saving': '保存中…',
        'settings.saved': '已保存。',
        'settings.savedReload': '已保存；插件正在重载，规则将在重载完成后生效。',
        'settings.error': '保存失败：{message}',
        'settings.loadError': '无法加载配置：{message}',
        'settings.invalidPath': '请使用绝对路径。',
        'settings.duplicate': '该路径已在保护列表中。',
        'settings.tooMany': '最多 100 条受保护路径。',
        'settings.hint': '保存会写入该插件在 profile 配置中的行；正在运行的回合不会被打断。',
        'common.none': '无',
      },
    }

    /* ------------------------------------------------------------------ */
    /* Utilities                                                           */
    /* ------------------------------------------------------------------ */

    /** Join class names. */
    function cx(...names) {
      return names.filter(Boolean).join(' ')
    }

    /** Format a number for display. */
    function fmt(value) {
      return new Intl.NumberFormat().format(typeof value === 'number' && Number.isFinite(value) ? value : 0)
    }

    /** Encode one query parameter. */
    function encode(value) {
      return encodeURIComponent(String(value))
    }

    /** Read a JSON response, throwing a structured Error for non-2xx answers. */
    async function getJson(url) {
      const response = await fetch(url, { headers: { accept: 'application/json' } })
      let body
      try {
        body = await response.json()
      } catch {
        body = undefined
      }
      if (!response.ok) {
        const error = new Error(body?.error?.message ?? `HTTP ${response.status}`)
        error.code = body?.error?.code
        error.status = response.status
        error.details = body?.error?.details
        throw error
      }
      return body
    }

    /** POST JSON and read a JSON response. */
    async function postJson(url, payload) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
      })
      let body
      try {
        body = await response.json()
      } catch {
        body = undefined
      }
      if (!response.ok) {
        const error = new Error(body?.error?.message ?? `HTTP ${response.status}`)
        error.code = body?.error?.code
        error.status = response.status
        error.details = body?.error?.details
        throw error
      }
      return body
    }

    /** Message of an unknown thrown value. */
    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    /** Data hook: fetch one URL and keep loading/ready/error state. */
    function useFetch(url, key) {
      const [state, setState] = useState({ status: url ? 'loading' : 'idle' })
      useEffect(() => {
        if (typeof url !== 'string' || url.length === 0) {
          setState({ status: 'idle' })
          return undefined
        }
        let cancelled = false
        setState({ status: 'loading' })
        getJson(url).then(data => {
          if (!cancelled) setState({ status: 'ready', data })
        }).catch(error => {
          if (!cancelled) setState({ status: 'error', error })
        })
        return () => { cancelled = true }
      }, [url, key])
      return state
    }

    /** Per-session `/turns` cache used by the chip and auto-open. */
    const turnsCache = new Map()
    const turnsInflight = new Map()

    /** Fetch the turn catalog with a short cache window. */
    function fetchTurns(sessionId, force = false) {
      const key = String(sessionId)
      const cached = turnsCache.get(key)
      if (!force && cached !== undefined && Date.now() - cached.at < 8000) return Promise.resolve(cached.data)
      const inflight = turnsInflight.get(key)
      if (inflight !== undefined) return inflight
      const request = getJson(`api/file-control.turns?sessionId=${encode(key)}`).then(data => {
        turnsCache.set(key, { at: Date.now(), data })
        turnsInflight.delete(key)
        return data
      }).catch(error => {
        turnsInflight.delete(key)
        throw error
      })
      turnsInflight.set(key, request)
      return request
    }

    /** Invalidate one session's turn cache. */
    function invalidateTurns(sessionId) {
      turnsCache.delete(String(sessionId))
    }

    /** Count the visible activity of a turn-catalog entry. */
    function activityOf(entry) {
      if (entry === undefined || entry === null) return 0
      return (entry.reads ?? 0) + (entry.writes ?? 0) + (entry.deletes ?? 0)
        + (entry.searches ?? 0) + (entry.shell ?? 0) + (entry.denied ?? 0)
    }

    /** Whether a catalog entry counts as a file-changing turn. */
    function changesOf(entry) {
      if (entry === undefined || entry === null) return false
      return entry.changed === true || (entry.writes ?? 0) + (entry.deletes ?? 0) > 0
    }

    /**
     * Counts shown by the turn-tail chip. Prefer the catalog's distinct-file
     * counts so the chip matches the panel; raw tool touches double-count a
     * file edited several times in one turn.
     */
    function summaryCountsOf(entry) {
      const changed = typeof entry?.changedFiles === 'number'
        ? entry.changedFiles
        : (entry?.writes ?? 0) + (entry?.deletes ?? 0)
      const read = typeof entry?.readFiles === 'number' ? entry.readFiles : (entry?.reads ?? 0)
      return { changed, read }
    }

    /* ------------------------------------------------------------------ */
    /* Styles                                                              */
    /* ------------------------------------------------------------------ */

    const CSS = `
.fce-root { display:flex; flex-direction:column; min-height:0; height:100%; color:var(--dsw-alias-label-primary); font-size:13px; }
.fce-head { display:flex; align-items:center; gap:8px; padding:10px 12px; border-bottom:1px solid var(--dsw-alias-border-l1); flex:none; }
.fce-title { font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.fce-select { min-width:0; max-width:190px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l2); border-radius:6px; padding:3px 6px; font-size:12px; }
.fce-btn { background:transparent; color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l2); border-radius:6px; padding:3px 9px; font-size:12px; cursor:pointer; white-space:nowrap; }
.fce-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
.fce-btn:disabled { opacity:.45; cursor:default; }
.fce-btn-primary { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); }
.fce-btn-danger { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
.fce-btn-xs { font-size:11px; padding:1px 6px; }
.fce-file-review { display:flex; gap:6px; align-items:center; padding:0 0 4px 24px; }
.fce-scroll { flex:1; min-height:0; overflow:auto; padding:8px 12px 16px; }
.fce-file-tab .fce-head { flex:none; }
.fce-file-tab .fce-scroll { padding:0 0 16px; }
.fce-file-tab .fce-note { padding:4px 12px; }
.fce-inline-row { display:flex; gap:6px; padding:0 10px; color:var(--dsw-alias-label-primary); font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:12px; line-height:1.55; }
.fce-inline-no { flex:none; min-width:38px; text-align:right; color:var(--dsw-alias-label-secondary); user-select:none; }
.fce-inline-prefix { flex:none; width:12px; color:var(--dsw-alias-label-secondary); user-select:none; }
.fce-inline-text { flex:1; min-width:0; white-space:pre-wrap; overflow-wrap:anywhere; }
.fce-inline-del { background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent); }
.fce-inline-add { background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); }
.fce-chips { display:flex; flex-wrap:wrap; gap:6px; padding:8px 12px 0; flex:none; }
.fce-chip { font-size:11px; color:var(--dsw-alias-label-secondary); border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:1px 8px; }
.fce-chip-danger { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.fce-note { color:var(--dsw-alias-label-secondary); font-size:12px; padding:4px 0; line-height:1.5; }
.fce-danger { color:var(--dsw-alias-state-error-primary); }
.fce-section { border:1px solid var(--dsw-alias-border-l1); border-radius:8px; margin:8px 0; overflow:hidden; background:var(--dsw-alias-bg-layer-1); }
.fce-section-head { display:flex; align-items:center; gap:8px; width:100%; background:transparent; border:0; color:inherit; padding:7px 10px; cursor:pointer; font-size:12px; text-align:left; }
.fce-section-head:hover { background:var(--dsw-alias-bg-layer-2); }
.fce-section-title { font-weight:600; flex:1; }
.fce-section-body { padding:2px 0 6px; }
.fce-file { border-top:1px solid var(--dsw-alias-border-l1); }
.fce-file:first-child { border-top:0; }
.fce-file-head { display:flex; align-items:center; gap:7px; width:100%; background:transparent; border:0; color:inherit; padding:6px 10px; cursor:pointer; text-align:left; min-width:0; }
.fce-file-head:hover { background:var(--dsw-alias-bg-layer-2); }
.fce-file-head:disabled { cursor:default; }
.fce-mark { flex:none; width:17px; height:17px; border-radius:4px; font-size:10px; font-weight:700; display:flex; align-items:center; justify-content:center; color:var(--dsw-alias-label-secondary); border:1px solid var(--dsw-alias-border-l2); }
.fce-mark[data-mark="M"] { color:var(--dsw-alias-state-warn-primary); border-color:var(--dsw-alias-state-warn-primary); }
.fce-mark[data-mark="A"] { color:var(--dsw-alias-state-success-primary); border-color:var(--dsw-alias-state-success-primary); }
.fce-mark[data-mark="D"] { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.fce-mark[data-mark="B"] { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.fce-mark[data-mark="R"] { color:var(--dsw-alias-label-secondary); }
.fce-path { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:12px; }
.fce-path-strike { text-decoration:line-through; opacity:.8; }
.fce-counts { flex:none; font-size:11px; font-family:ui-monospace, SFMono-Regular, Consolas, monospace; }
.fce-added { color:var(--dsw-alias-state-success-primary); }
.fce-deleted { color:var(--dsw-alias-state-error-primary); }
.fce-tag { flex:none; font-size:10px; color:var(--dsw-alias-label-secondary); border:1px solid var(--dsw-alias-border-l1); border-radius:999px; padding:0 5px; }
.fce-failed .fce-path { color:var(--dsw-alias-label-secondary); }
.fce-failed .fce-counts { opacity:.75; }
.fce-blocked .fce-path { color:var(--dsw-alias-state-error-primary); }
.fce-diff { margin:0 10px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; overflow:auto; max-height:420px; background:var(--dsw-alias-bg-base); font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:12px; line-height:1.5; }
.fce-line { display:flex; min-width:max-content; white-space:pre; }
.fce-num { flex:none; width:3.4em; padding:0 6px; text-align:right; color:var(--dsw-alias-label-secondary); user-select:none; }
.fce-sign { flex:none; width:1.2em; text-align:center; color:var(--dsw-alias-label-secondary); }
.fce-code { padding-right:10px; flex:1; }
.fce-line-add { background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, transparent); }
.fce-line-add .fce-sign { color:var(--dsw-alias-state-success-primary); }
.fce-line-del { background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 13%, transparent); }
.fce-line-del .fce-sign { color:var(--dsw-alias-state-error-primary); }
.fce-hunk { padding:2px 10px; color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-2); font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:11px; }
.fce-kv { font-size:12px; color:var(--dsw-alias-label-secondary); padding:4px 10px; display:flex; gap:8px; align-items:baseline; }
.fce-kv code { font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:11px; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l1); border-radius:4px; padding:0 4px; overflow-wrap:anywhere; }
.fce-review { margin:10px 0 4px; border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:10px; background:var(--dsw-alias-bg-layer-1); }
.fce-review-title { font-weight:600; margin-bottom:6px; }
.fce-review-row { display:flex; gap:8px; flex-wrap:wrap; margin-top:8px; }
.fce-review-list { margin:6px 0 0; padding-left:18px; font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.6; }
.fce-overlay { position:absolute; inset:0; background:color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); display:flex; align-items:center; justify-content:center; padding:16px; z-index:5; }
.fce-dialog { width:100%; max-width:420px; max-height:100%; overflow:auto; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-overlay); padding:14px; }
.fce-dialog-title { font-weight:600; margin-bottom:8px; }
.fce-dialog-body { font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.6; }
.fce-actions { display:flex; gap:8px; justify-content:flex-end; margin-top:12px; }
.fce-empty { padding:24px 12px; text-align:center; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; }
.fce-error { color:var(--dsw-alias-state-error-primary); }
.fce-settings { padding:16px 20px 32px; max-width:760px; color:var(--dsw-alias-label-primary); font-size:13px; }
.fce-settings h2 { font-size:15px; margin:0 0 4px; }
.fce-settings h3 { font-size:13px; margin:18px 0 8px; }
.fce-settings-desc { color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.6; margin-bottom:8px; }
.fce-settings-row { display:flex; align-items:center; gap:10px; margin:8px 0; flex-wrap:wrap; }
.fce-settings-label { min-width:190px; color:var(--dsw-alias-label-secondary); font-size:12px; }
.fce-input { background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); border:1px solid var(--dsw-alias-border-l2); border-radius:6px; padding:4px 8px; font-size:12px; min-width:0; }
.fce-input-grow { flex:1; }
.fce-rule { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--dsw-alias-border-l1); flex-wrap:wrap; }
.fce-rule-path { font-family:ui-monospace, SFMono-Regular, Consolas, monospace; font-size:12px; flex:1; min-width:200px; overflow-wrap:anywhere; }
.fce-select-sm { max-width:230px; }
.fce-status { font-size:12px; color:var(--dsw-alias-state-success-primary); }
.fce-checkbox { width:14px; height:14px; }
.fce-chip-btn { background:transparent; border:0; color:var(--dsw-alias-label-secondary); font-size:11px; cursor:pointer; padding:2px 0; text-align:left; }
.fce-chip-btn:hover { color:var(--dsw-alias-label-primary); }
`

    /** Component-local stylesheet. */
    function StyleTag() {
      return h('style', { dangerouslySetInnerHTML: { __html: CSS } })
    }

    /* ------------------------------------------------------------------ */
    /* Diff                                                                */
    /* ------------------------------------------------------------------ */

    /** Render one workspace comparison. */
    function DiffView({ diff, t }) {
      if (diff === null || diff === undefined) return null
      if (diff.kind === 'binary') return h('div', { className: 'fce-note' }, t('panel.diffBinary'))
      if (diff.kind === 'oversized') return h('div', { className: 'fce-note' }, t('panel.diffOversized'))
      const rows = []
      let key = 0
      for (const hunk of Array.isArray(diff.hunks) ? diff.hunks : []) {
        rows.push(h('div', { className: 'fce-hunk', key: `h${key++}` },
          `@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`))
        let oldLine = hunk.oldStart
        let newLine = hunk.newStart
        for (const line of Array.isArray(hunk.lines) ? hunk.lines : []) {
          const sign = typeof line === 'string' && line.length > 0 ? line[0] : ' '
          const text = typeof line === 'string' ? line.slice(1) : ''
          let oldNo = ''
          let newNo = ''
          if (sign === ' ') {
            oldNo = String(oldLine++)
            newNo = String(newLine++)
          } else if (sign === '-') {
            oldNo = String(oldLine++)
          } else if (sign === '+') {
            newNo = String(newLine++)
          }
          rows.push(h('div', {
            className: cx('fce-line', sign === '+' && 'fce-line-add', sign === '-' && 'fce-line-del'),
            key: `l${key++}`,
          },
          h('span', { className: 'fce-num' }, oldNo),
          h('span', { className: 'fce-num' }, newNo),
          h('span', { className: 'fce-sign' }, sign),
          h('span', { className: 'fce-code' }, text)))
        }
      }
      return h('div', { className: 'fce-diff' },
        diff.coarse === true ? h('div', { className: 'fce-note' }, t('panel.diffCoarse')) : null,
        rows)
    }

    /** Lazy diff loader for one expanded file. */
    function DiffLoader({ url, t }) {
      const state = useFetch(url, url)
      if (state.status === 'loading') return h('div', { className: 'fce-note' }, t('panel.loading'))
      if (state.status === 'error') return h('div', { className: 'fce-note fce-danger' }, t('panel.diffUnavailable'))
      return h(DiffView, { diff: state.data, t })
    }

    /* ------------------------------------------------------------------ */
    /* Panel pieces                                                        */
    /* ------------------------------------------------------------------ */

    /** One collapsible section. */
    function Section({ title, count, children, t }) {
      const [open, setOpen] = useState(true)
      if (!count) return null
      return h('div', { className: 'fce-section' },
        h('button', {
          type: 'button',
          className: 'fce-section-head',
          'aria-expanded': open,
          onClick: () => setOpen(value => !value),
        },
        h('span', { className: 'fce-section-title' }, title),
        h('span', { className: 'fce-chip' }, String(count)),
        h('span', null, open ? '▾' : '▸')),
        open ? h('div', { className: 'fce-section-body' }, children) : null)
    }

    /** One merged file row with an optional inline comparison. */
    function FileRow({ file, sessionId, turn, t, showCounts, running, expanded, onToggle, onOpenFile, review, onFileAction, busy }) {
      const hasDiff = file.changed === true && Number.isSafeInteger(file.index)
      const diffUrl = hasDiff
        ? `api/file-control.diff?sessionId=${encode(sessionId)}&turn=${encode(turn)}&index=${encode(file.index)}`
        : undefined
      const open = expanded === true && diffUrl !== undefined
      return h('div', { className: cx('fce-file', file.blocked ? 'fce-blocked' : file.failed && 'fce-failed') },
        h('button', {
          type: 'button',
          className: 'fce-file-head',
          'aria-expanded': open,
          title: diffUrl !== undefined ? `${file.path}\n${t('panel.openFileHint')}` : file.path,
          onClick: () => { if (diffUrl !== undefined) onToggle?.(file.path) },
          onDoubleClick: event => {
            if (diffUrl === undefined) return
            event.preventDefault()
            onOpenFile?.(file)
          },
        },
        h('span', { className: 'fce-mark', 'data-mark': file.mark }, file.mark),
        h('span', {
          className: cx('fce-path', file.mark === 'D' && 'fce-path-strike'),
          title: file.path,
        }, file.display),
        file.changed === true && showCounts !== false
          ? h('span', { className: 'fce-counts' },
            h('span', { className: 'fce-added' }, `+${fmt(file.added)}`),
            ' ',
            h('span', { className: 'fce-deleted' }, `-${fmt(file.deleted)}`))
          : file.changed === true
            ? h('span', { className: 'fce-tag' }, running === true ? t('panel.pendingTag') : t('panel.noSummaryTag'))
            : null,
        file.read === true && file.changed === true ? h('span', { className: 'fce-tag' }, t('panel.readTag')) : null,
        file.selfDiff === true ? h('span', { className: 'fce-tag' }, t('panel.selfDiffTag')) : null,
        h('span', null, diffUrl !== undefined ? (open ? '▾' : '▸') : '')),
        expanded ? h(DiffLoader, { url: diffUrl, t }) : null,
        file.changed === true && review !== undefined && review !== null
          ? (() => {
            const state = Array.isArray(review.fileDecisions)
              ? review.fileDecisions.find(item => item.path === file.path)
              : undefined
            if (state === undefined) return null
            if (state.decision === 'kept' || state.decision === 'reverted') {
              const label = state.decision === 'kept' ? t('review.fileKept') : t('review.fileReverted')
              return h('div', { className: 'fce-file-review' }, h('span', { className: 'fce-tag' }, label))
            }
            if (review.fileActionsAvailable !== true) {
              return state.decision === 'failed'
                ? h('div', { className: 'fce-file-review' }, h('span', { className: 'fce-tag' }, t('review.fileFailed')))
                : null
            }
            const revertTitle = state.revertible === true
              ? undefined
              : state.reason !== undefined
                ? `${t('review.fileNotRevertible')}: ${reasonText(t, state.reason)}`
                : t('review.fileNotRevertible')
            return h('div', { className: 'fce-file-review' },
              state.decision === 'failed' ? h('span', { className: 'fce-tag' }, t('review.fileFailed')) : null,
              h('button', {
                type: 'button',
                className: 'fce-btn fce-btn-xs',
                disabled: busy === true,
                onClick: event => { event.stopPropagation(); onFileAction?.(file, 'keep') },
              }, t('review.fileKeep')),
              h('button', {
                type: 'button',
                className: 'fce-btn fce-btn-xs fce-btn-danger',
                disabled: busy === true || state.revertible !== true,
                title: revertTitle,
                onClick: event => { event.stopPropagation(); onFileAction?.(file, 'revert') },
              }, t('review.fileRevert')))
          })()
          : null,
        file.blocked === true ? h('div', { className: 'fce-note fce-danger' }, t('panel.blockedNote')) : null)
    }

    /** Key/value row for searches, shell, blocked and other entries. */
    function KvRow({ label, value, detail, danger }) {
      return h('div', { className: 'fce-kv' },
        label ? h('span', null, label) : null,
        value !== undefined && value !== null && value !== '' ? h('code', null, String(value)) : null,
        detail !== undefined && detail !== null && detail !== '' ? h('span', null, String(detail)) : null)
    }

    /** Human-readable reason for the review state. */
    function reasonText(t, reason) {
      const key = `review.reason.${String(reason)}`
      const text = t(key)
      return text === key ? String(reason) : text
    }

    /** Turn review bar: keep, preview, confirm and revert. */
    function ReviewBar({ review, sessionId, turn, t, onChanged }) {
      const [phase, setPhase] = useState('idle')
      const [preview, setPreview] = useState(null)
      const [result, setResult] = useState(null)
      const [error, setError] = useState(null)
      if (review === null || review === undefined) return null
      const status = review.status ?? 'none'
      const nonRevertible = Array.isArray(review.nonRevertible) ? review.nonRevertible : []
      const skipped = Array.isArray(review.skipped) ? review.skipped : []
      const captured = typeof review.capturedCount === 'number' ? review.capturedCount : 0
      // Keep and revert have different requirements: a turn can still be kept
      // when no before-image exists, but then no revert may be offered. Gate
      // the revert on a previewable plan too, so an older Host that still
      // reported `available` for an empty plan cannot light the button.
      const hasPlan = Array.isArray(review.plan) && review.plan.length > 0
      const hasConflicts = Array.isArray(review.conflicts) && review.conflicts.length > 0
      const revertAvailable = review.available === true && (hasPlan || hasConflicts)
      const keepAvailable = review.keepAvailable === undefined ? review.available === true : review.keepAvailable === true
      if (status === 'none' || status === 'disabled') return null
      if (captured === 0 && nonRevertible.length === 0 && !keepAvailable
        && status !== 'reverted' && status !== 'partial') return null
      const statusLabel = status === 'kept' ? t('review.kept')
        : status === 'reverted' ? t('review.reverted')
          : status === 'partial' ? t('review.partial') : null
      const startPreview = async () => {
        setPhase('loading')
        setError(null)
        try {
          const data = await postJson('api/file-control.review/preview', { sessionId, turn })
          setPreview(data)
          setPhase('confirm')
        } catch (cause) {
          setError(t('review.previewFailed', { message: messageOf(cause) }))
          setPhase('idle')
        }
      }
      const doRevert = async () => {
        setPhase('applying')
        setError(null)
        try {
          const data = await postJson('api/file-control.review/revert', { sessionId, turn })
          setResult(data)
          setPhase('done')
          invalidateTurns(sessionId)
          if (typeof onChanged === 'function') onChanged()
        } catch (cause) {
          setError(t('review.revertFailed', { message: messageOf(cause) }))
          setPhase('confirm')
        }
      }
      const doKeep = async () => {
        setPhase('loading')
        setError(null)
        try {
          await postJson('api/file-control.review/keep', { sessionId, turn })
          invalidateTurns(sessionId)
          if (typeof onChanged === 'function') onChanged()
        } catch (cause) {
          setError(t('review.revertFailed', { message: messageOf(cause) }))
        } finally {
          setPhase('idle')
        }
      }
      const okCount = Array.isArray(result?.results) ? result.results.filter(item => item.ok === true).length : 0
      const failedCount = Array.isArray(result?.results) ? result.results.length - okCount : 0
      const canApply = preview !== null
        && Array.isArray(preview.plan) && preview.plan.length > 0
        && !(Array.isArray(preview.conflicts) && preview.conflicts.length > 0)
      return h('div', { className: 'fce-review' },
        h('div', { className: 'fce-review-title' }, t('review.title')),
        statusLabel !== null ? h('div', { className: 'fce-status' }, statusLabel) : null,
        result !== null ? h(React.Fragment, null,
          h('div', { className: 'fce-note' },
            t('review.resultOk', { ok: String(okCount) }),
            failedCount > 0 ? ` · ${t('review.resultFailed', { failed: String(failedCount) })}` : null),
          failedCount > 0
            ? h('ul', { className: 'fce-review-list' },
              result.results.filter(item => item.ok !== true).map(item => h('li', { key: String(item.path) },
                `${item.display ?? item.path} — ${item.error ?? 'failed'}`)))
            : null) : null,
        error !== null ? h('div', { className: 'fce-note fce-danger' }, error) : null,
        result === null && status === 'pending' && phase === 'idle'
          ? (keepAvailable || revertAvailable
            ? h(React.Fragment, null,
              h('div', { className: 'fce-review-row' },
                keepAvailable
                  ? h('button', { type: 'button', className: 'fce-btn', onClick: () => { void doKeep() } }, t('review.keep'))
                  : null,
                revertAvailable
                  ? h('button', {
                    type: 'button',
                    className: 'fce-btn fce-btn-danger',
                    onClick: () => { void startPreview() },
                  }, t('review.revert'))
                  : null),
              keepAvailable ? h('div', { className: 'fce-note' }, t('review.keepHint')) : null,
              revertAvailable
                ? null
                : h('div', { className: 'fce-note' }, t('review.unavailable', { reason: reasonText(t, review.reason) })),
              nonRevertible.length > 0 ? h('div', { className: 'fce-note' },
                t('review.nonRevertible'),
                ': ',
                nonRevertible.map(item => `${item.display} (${reasonText(t, item.reason)})`).join('; ')) : null)
            : h('div', { className: 'fce-note' }, t('review.unavailable', { reason: reasonText(t, review.reason) })))
          : null,
        phase === 'loading' ? h('div', { className: 'fce-note' }, t('panel.loading')) : null,
        phase === 'applying' ? h('div', { className: 'fce-note' }, t('review.applying')) : null,
        phase === 'confirm' && preview !== null
          ? h(React.Fragment, null,
            h('div', { className: 'fce-dialog' },
              h('div', { className: 'fce-dialog-title' }, t('review.confirmTitle')),
              h('div', { className: 'fce-dialog-body' }, t('review.confirmBody')),
              Array.isArray(preview.plan) && preview.plan.length > 0
                ? h('ul', { className: 'fce-review-list' },
                  preview.plan.map(item => h('li', { key: `${item.path}:${item.action}` },
                    `${item.display} — ${item.action === 'delete' ? t('review.delete') : t('review.restore')}`)))
                : null,
              Array.isArray(preview.conflicts) && preview.conflicts.length > 0
                ? h(React.Fragment, null,
                  h('div', { className: 'fce-note fce-danger' }, t('review.conflicts')),
                  h('ul', { className: 'fce-review-list' },
                    preview.conflicts.map(item => h('li', { key: String(item.path) },
                      `${item.display} (${reasonText(t, item.reason)})`))))
                : null,
              Array.isArray(preview.nonRevertible) && preview.nonRevertible.length > 0
                ? h(React.Fragment, null,
                  h('div', { className: 'fce-note' }, t('review.nonRevertible')),
                  h('ul', { className: 'fce-review-list' },
                    preview.nonRevertible.map(item => h('li', { key: String(item.path) },
                      `${item.display} (${reasonText(t, item.reason)})`))))
                : null,
              canApply === false && !(Array.isArray(preview.conflicts) && preview.conflicts.length > 0)
                ? h('div', { className: 'fce-note' }, t('review.emptyPlan'))
                : null,
              canApply === false
                ? h('div', { className: 'fce-actions' },
                  h('button', { type: 'button', className: 'fce-btn', onClick: () => { setPhase('idle') } }, t('review.cancel')))
                : h('div', { className: 'fce-actions' },
                  h('button', { type: 'button', className: 'fce-btn', onClick: () => { setPhase('idle') } }, t('review.cancel')),
                  h('button', { type: 'button', className: 'fce-btn fce-btn-danger', onClick: () => { void doRevert() } }, t('review.confirm')))))
          : null)
    }

    /* ------------------------------------------------------------------ */
    /* Panel                                                               */
    /* ------------------------------------------------------------------ */

    /** The right-Sidebar tab body for one session. */
    function PanelBody(props) {
      const { sessionId, t, useTabInfo, openFileTab } = props
      const info = useTabInfo()
      const navigation = info?.tab?.navigation
      const paramsTurn = navigation?.params?.turn
      const revision = navigation?.revision
      const [selected, setSelected] = useState(typeof paramsTurn === 'number' ? paramsTurn : undefined)
      const [turnsNonce, setTurnsNonce] = useState(0)
      const [turnNonce, setTurnNonce] = useState(0)
      const turnsUrl = `api/file-control.turns?sessionId=${encode(sessionId)}&_=${turnsNonce}`
      const turnsState = useFetch(turnsUrl, `${sessionId}:${turnsNonce}`)
      const rounds = turnsState.status === 'ready' && Array.isArray(turnsState.data?.turns) ? turnsState.data.turns : []
      const configuredOpen = turnsState.status === 'ready' ? Number(turnsState.data?.policy?.ui?.maxOpenDiffs) : NaN
      const maxOpenDiffs = Number.isSafeInteger(configuredOpen) && configuredOpen > 0 ? configuredOpen : 3
      const [openPaths, setOpenPaths] = useState([])
      const [fileActionBusy, setFileActionBusy] = useState(false)
      const [fileActionError, setFileActionError] = useState(null)
      const togglePath = (path) => {
        setOpenPaths(previous => {
          if (previous.includes(path)) return previous.filter(item => item !== path)
          return [...previous, path].slice(-maxOpenDiffs)
        })
      }
      useEffect(() => {
        setOpenPaths([])
      }, [selected])
      useEffect(() => {
        setOpenPaths(previous => previous.length <= maxOpenDiffs ? previous : previous.slice(-maxOpenDiffs))
      }, [maxOpenDiffs])

      const lastRevision = useRef(-1)

      useEffect(() => {
        if (typeof paramsTurn === 'number') setSelected(paramsTurn)
        if (typeof revision !== 'number' || lastRevision.current === revision) return
        const first = lastRevision.current === -1
        lastRevision.current = revision
        if (first) return
        // A new navigation (automatic opening, manual open at another turn)
        // must not render a stale turn catalog beside a fresh turn payload.
        invalidateTurns(sessionId)
        setTurnsNonce(value => value + 1)
        setTurnNonce(value => value + 1)
      }, [paramsTurn, revision, sessionId])

      useEffect(() => {
        if (typeof paramsTurn === 'number') return
        if (selected !== undefined) return
        if (turnsState.status !== 'ready') return
        const active = [...rounds].reverse().find(entry => activityOf(entry) > 0)
        const fallback = rounds.length > 0 ? rounds[rounds.length - 1] : undefined
        const choice = active ?? fallback
        if (choice !== undefined) setSelected(choice.turn)
      }, [turnsState.status, rounds, selected, paramsTurn])

      const turnUrl = typeof selected === 'number'
        ? `api/file-control.turn?sessionId=${encode(sessionId)}&turn=${encode(selected)}&_=${turnNonce}`
        : ''
      const turnState = useFetch(turnUrl, turnUrl)
      const refresh = () => {
        invalidateTurns(sessionId)
        setTurnsNonce(value => value + 1)
        setTurnNonce(value => value + 1)
      }
      const data = turnState.status === 'ready' ? turnState.data : null
      const actOnFile = async (file, action) => {
        if (data === null || fileActionBusy) return
        setFileActionBusy(true)
        setFileActionError(null)
        try {
          await postJson('api/file-control.review/file', {
            sessionId,
            turn: data.turn,
            path: file.path,
            action,
          })
          invalidateTurns(sessionId)
          setTurnNonce(value => value + 1)
        } catch (cause) {
          setFileActionError(t('review.fileActionFailed', { message: messageOf(cause) }))
        } finally {
          setFileActionBusy(false)
        }
      }
      const files = Array.isArray(data?.files) ? data.files : []
      const changedFiles = files.filter(file => file.changed === true || file.blocked === true)
      const readFiles = files.filter(file => file.changed !== true && file.blocked !== true)
      const degraded = Array.isArray(data?.degraded) ? data.degraded : []
      const policy = turnsState.status === 'ready' ? turnsState.data?.policy : undefined
      const running = data !== null && data.ended !== true
      const summaryReady = data !== null && data.changed !== null
      const selectValue = selected === undefined ? (rounds[0]?.turn ?? '') : selected

      return h('div', { className: 'fce-root', 'data-file-control-panel': true },
        h(StyleTag),
        h('div', { className: 'fce-head' },
          h('span', { className: 'fce-title' }, t('panel.title')),
          rounds.length > 0
            ? h('select', {
              className: 'fce-select',
              value: String(selectValue),
              'aria-label': t('panel.turn'),
              onChange: event => { setSelected(Number(event.target.value)) },
            }, rounds.map(entry => h('option', { key: entry.turn, value: String(entry.turn) },
              entry.ended === false
                ? t('panel.running', { turn: String(entry.turn) })
                : t('panel.turnOption', {
                  turn: String(entry.turn),
                  changed: String(entry.changedFiles ?? (entry.writes ?? 0) + (entry.deletes ?? 0)),
                  read: String(entry.readFiles ?? entry.reads ?? 0),
                }))))
            : null,
          h('button', { type: 'button', className: 'fce-btn', onClick: refresh }, t('panel.refresh'))),
        turnsState.status === 'error'
          ? h('div', { className: 'fce-empty fce-error' }, t('panel.error', { message: messageOf(turnsState.error) }))
          : null,
        degraded.length > 0
          ? h('div', { className: 'fce-chips' },
            degraded.map(code => h('span', { key: code, className: 'fce-chip' }, t(`panel.degraded.${code}`) === `panel.degraded.${code}` ? code : t(`panel.degraded.${code}`))))
          : null,
        data !== null
          ? h('div', { className: 'fce-chips' },
            running
              ? h('span', { className: 'fce-chip' }, t('panel.running', { turn: String(data.turn) }))
              : h(React.Fragment, null,
                h('span', { className: 'fce-chip' }, t('panel.countChanged', { count: String(data.counts?.changed ?? changedFiles.length) })),
                h('span', { className: 'fce-chip' }, t('panel.countRead', { count: String(data.counts?.read ?? readFiles.length) })),
                (data.counts?.blocked ?? 0) > 0
                  ? h('span', { className: 'fce-chip fce-chip-danger' }, t('panel.countBlocked', { count: String(data.counts.blocked) }))
                  : null))
          : null,
        h('div', { className: 'fce-scroll' },
          running ? h('div', { className: 'fce-note' }, t('panel.runningNote')) : null,
          fileActionError !== null ? h('div', { className: 'fce-note fce-danger' }, fileActionError) : null,
          turnsState.status === 'ready' && rounds.length === 0 ? h('div', { className: 'fce-empty' }, t('panel.noTurns')) : null,
          turnState.status === 'loading' ? h('div', { className: 'fce-empty' }, t('panel.loading')) : null,
          turnState.status === 'error'
            ? h('div', { className: 'fce-empty fce-error' },
              t('panel.error', { message: messageOf(turnState.error) }),
              ' ',
              h('button', { type: 'button', className: 'fce-btn', onClick: refresh }, t('panel.retry')))
            : null,
          data !== null && files.length === 0 && (data.searches?.length ?? 0) === 0
            && (data.shell?.length ?? 0) === 0 && (data.denied?.length ?? 0) === 0
            && (data.others?.length ?? 0) === 0
            ? h('div', { className: 'fce-empty' }, t('panel.empty'))
            : null,
          data !== null
            ? h(Section, { title: t('panel.changed'), count: changedFiles.length, t },
              changedFiles.map(file => h(FileRow, {
                key: `${file.path}:${file.mark}`,
                file,
                sessionId,
                turn: data.turn,
                t,
                showCounts: summaryReady,
                running,
                expanded: openPaths.includes(file.path),
                onToggle: togglePath,
                onOpenFile: file => { if (Number.isSafeInteger(file.index)) openFileTab?.(data.turn, file.index) },
                review: data.review,
                onFileAction: actOnFile,
                busy: fileActionBusy,
              })))
            : null,
          data !== null
            ? h(Section, { title: t('panel.read'), count: readFiles.length, t },
              readFiles.map(file => h(FileRow, {
                key: `${file.path}:${file.mark}`,
                file,
                sessionId,
                turn: data.turn,
                t,
                showCounts: summaryReady,
                running,
                expanded: openPaths.includes(file.path),
                onToggle: togglePath,
                onOpenFile: file => { if (Number.isSafeInteger(file.index)) openFileTab?.(data.turn, file.index) },
                review: data.review,
                onFileAction: actOnFile,
                busy: fileActionBusy,
              })))
            : null,
          data !== null && Array.isArray(data.searches) && data.searches.length > 0
            ? h(Section, { title: t('panel.searches'), count: data.searches.length, t },
              data.searches.map((entry, index) => h(KvRow, {
                key: `s${index}`,
                label: entry.tool,
                value: entry.pattern,
                detail: entry.path ? `${t('panel.scope')}: ${entry.path}` : undefined,
              })))
            : null,
          data !== null && Array.isArray(data.shell) && data.shell.length > 0
            ? h(Section, { title: t('panel.shell'), count: data.shell.length, t },
              h('div', { className: 'fce-note' }, t('panel.shellWarning')),
              data.shell.map((entry, index) => h(KvRow, {
                key: `sh${index}`,
                label: entry.ok === false ? '✕' : '›',
                value: entry.command,
                detail: entry.workdir,
              })))
            : null,
          data !== null && Array.isArray(data.denied) && data.denied.length > 0
            ? h(Section, { title: t('panel.blocked'), count: data.denied.length, t },
              data.denied.map((entry, index) => h(KvRow, {
                key: `d${index}`,
                label: entry.tool,
                value: entry.path,
                detail: entry.rule ? t('panel.rule', { rule: entry.rule }) : undefined,
                danger: true,
              })))
            : null,
          data !== null && Array.isArray(data.others) && data.others.length > 0
            ? h(Section, { title: t('panel.others'), count: data.others.length, t },
              data.others.map((entry, index) => h(KvRow, {
                key: `o${index}`,
                label: entry.tool,
                value: entry.path,
              })))
            : null,
          data !== null
            ? h(ReviewBar, {
              review: data.review,
              sessionId,
              turn: data.turn,
              t,
              onChanged: refresh,
            })
            : null,
          data !== null && data.truncated === true ? h('div', { className: 'fce-note' }, t('panel.truncated')) : null,
          policy !== undefined && policy?.protection?.mode === 'off'
            ? h('div', { className: 'fce-note' }, t('panel.guardOff'))
            : null,
          h('div', { className: 'fce-note' }, t('panel.settingsHint'))))
    }

    /* ------------------------------------------------------------------ */
    /* Turn-tail chip                                                      */
    /* ------------------------------------------------------------------ */

    /** Compact row in a completed turn that opens this turn's panel. */
    function TurnTailChip(props) {
      const { sessionId, turn, t, openPanel } = props
      const turnNumber = typeof turn?.turn === 'number' ? turn.turn : undefined
      const [state, setState] = useState({ status: 'idle' })
      useEffect(() => {
        let cancelled = false
        if (typeof turnNumber !== 'number') return undefined
        fetchTurns(sessionId).then(data => {
          if (!cancelled) setState({ status: 'ready', data })
        }).catch(() => {
          if (!cancelled) setState({ status: 'error' })
        })
        return () => { cancelled = true }
      }, [sessionId, turnNumber])
      if (state.status !== 'ready' || typeof turnNumber !== 'number') return null
      const entry = (state.data.turns ?? []).find(item => item.turn === turnNumber)
      if (entry === undefined || activityOf(entry) === 0) return null
      const { changed, read } = summaryCountsOf(entry)
      return h('button', {
        type: 'button',
        className: 'fce-chip-btn',
        onClick: () => { if (typeof openPanel === 'function') openPanel(turnNumber) },
      }, t('chip.summary', { changed: String(changed), read: String(read) }))
    }

    /** Settings navigation glyph for the top-level section. */
    function SettingsIcon(props) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        'aria-hidden': true,
        className: props?.className,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.4,
        strokeLinejoin: 'round',
      },
      h('path', { d: 'M8 1.8 13 3.6v4.2c0 3.4-2.3 5.9-5 6.9-2.7-1-5-3.5-5-6.9V3.6z' }),
      h('path', { d: 'M5.6 7.9 7.3 9.6l3.1-3.3', strokeLinecap: 'round' }))
    }

    /**
     * The row configuration page inside Plugins → this bundle → the
     * file-control-engine row. `summary` is the row's one-liner; `page` is the
     * same form as the top-level settings section.
     */
    function PluginRowSettings(props) {
      const { view, t, pickDirectory } = props
      if (view === 'summary') return h('span', null, t('settings.summary'))
      return h(SettingsPage, { t, pickDirectory })
    }

    /** Split text into lines without the trailing sentinel. */
    function splitTextLines(text) {
      if (typeof text !== 'string' || text.length === 0) return []
      const lines = text.replace(/\r\n/g, '\n').split('\n')
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
      return lines
    }

    /**
     * Combine the current full file with the turn diff into aligned
     * before/after rows. Unchanged gaps come from the current file; changed
     * spans come from the unified hunks. This is the merged Beyond-Compare-like
     * view used by the separate file tab.
     */
    function buildMergedRows(content, diff, maxLines) {
      const current = splitTextLines(content)
      const limit = Number.isSafeInteger(maxLines) && maxLines > 0 ? maxLines : 5000
      const hunks = Array.isArray(diff?.hunks) ? [...diff.hunks].sort((a, b) => (a.newStart ?? a.oldStart ?? 0) - (b.newStart ?? b.oldStart ?? 0)) : []
      const rows = []
      let oldLine = 1
      let newLine = 1
      let hitLimit = false
      const push = (left, right, type) => {
        if (rows.length >= limit) {
          hitLimit = true
          return false
        }
        rows.push({ left, right, type })
        return true
      }
      for (const hunk of hunks) {
        if (hitLimit) break
        const targetNew = Number.isSafeInteger(hunk.newStart) && hunk.newStart > 0 ? hunk.newStart : newLine
        const targetOld = Number.isSafeInteger(hunk.oldStart) && hunk.oldStart > 0 ? hunk.oldStart : oldLine
        while (newLine < targetNew) {
          const text = current[newLine - 1] ?? ''
          if (!push({ no: oldLine, text }, { no: newLine, text }, 'same')) break
          oldLine += 1
          newLine += 1
        }
        oldLine = targetOld
        newLine = targetNew
        let deletions = []
        let additions = []
        const flush = () => {
          const count = Math.max(deletions.length, additions.length)
          for (let index = 0; index < count; index += 1) {
            const left = deletions[index]
            const right = additions[index]
            push(left, right, left !== undefined && right !== undefined ? 'change' : left !== undefined ? 'del' : 'add')
          }
          deletions = []
          additions = []
        }
        for (const raw of Array.isArray(hunk.lines) ? hunk.lines : []) {
          if (typeof raw !== 'string' || raw.length === 0) continue
          const prefix = raw[0]
          const text = raw.slice(1)
          if (prefix === '-') {
            deletions.push({ no: oldLine, text })
            oldLine += 1
          } else if (prefix === '+') {
            additions.push({ no: newLine, text })
            newLine += 1
          } else {
            flush()
            push({ no: oldLine, text }, { no: newLine, text }, 'same')
            oldLine += 1
            newLine += 1
          }
        }
        flush()
      }
      while (newLine <= current.length) {
        const text = current[newLine - 1] ?? ''
        if (!push({ no: oldLine, text }, { no: newLine, text }, 'same')) break
        oldLine += 1
        newLine += 1
      }
      return { rows, truncated: hitLimit }
    }

    /** Flatten aligned before/after rows into one merged inline column. */
    function inlineMergedRows(rows) {
      const out = []
      for (const row of Array.isArray(rows) ? rows : []) {
        if (row.type === 'same') {
          const cell = row.right ?? row.left
          if (cell !== undefined) out.push({ no: cell.no, text: cell.text, prefix: ' ', type: 'same' })
        } else if (row.type === 'del') {
          if (row.left !== undefined) out.push({ no: row.left.no, text: row.left.text, prefix: '-', type: 'del' })
        } else if (row.type === 'add') {
          if (row.right !== undefined) out.push({ no: row.right.no, text: row.right.text, prefix: '+', type: 'add' })
        } else if (row.type === 'change') {
          if (row.left !== undefined) out.push({ no: row.left.no, text: row.left.text, prefix: '-', type: 'del' })
          if (row.right !== undefined) out.push({ no: row.right.no, text: row.right.text, prefix: '+', type: 'add' })
        }
      }
      return out
    }

    /* ------------------------------------------------------------------ */
    /* Full-file + diff tab                                                */
    /* ------------------------------------------------------------------ */

    /** One file opened from a turn row: full file and changes in one view. */
    function FilePanel(props) {
      const { sessionId, t, useTabInfo } = props
      const info = useTabInfo()
      const navigation = info?.tab?.navigation
      const turn = Number(navigation?.params?.turn)
      const index = Number(navigation?.params?.index)
      const valid = Number.isSafeInteger(turn) && Number.isSafeInteger(index)
      const fileUrl = valid
        ? `api/file-control.file?sessionId=${encode(sessionId)}&turn=${encode(turn)}&index=${encode(index)}`
        : ''
      const diffUrl = valid
        ? `api/file-control.diff?sessionId=${encode(sessionId)}&turn=${encode(turn)}&index=${encode(index)}`
        : ''
      const state = useFetch(fileUrl, fileUrl)
      const diffState = useFetch(diffUrl, diffUrl)
      const data = state.status === 'ready' ? state.data : null
      const diff = diffState.status === 'ready' ? diffState.data : undefined
      const merged = useMemo(
        () => buildMergedRows(data?.content ?? '', diff, data?.lineLimit ?? 5000),
        [data?.content, data?.lineLimit, diff],
      )
      const lines = useMemo(() => inlineMergedRows(merged.rows), [merged.rows])
      const header = data === null ? t('fileTab.title') : data.display
      return h('div', { className: 'fce-root fce-file-tab' },
        h(StyleTag),
        h('div', { className: 'fce-head' },
          h('span', { className: 'fce-title', title: data?.path ?? header }, header),
          data?.mark !== undefined ? h('span', { className: 'fce-mark', 'data-mark': data.mark }, data.mark) : null),
        h('div', { className: 'fce-scroll' },
          valid ? null : h('div', { className: 'fce-note fce-danger' }, t('fileTab.loadError', { message: 'invalid turn/index' })),
          state.status === 'loading' ? h('div', { className: 'fce-note' }, t('fileTab.loading')) : null,
          state.status === 'error' ? h('div', { className: 'fce-note fce-danger' }, t('fileTab.loadError', { message: messageOf(state.error) })) : null,
          data !== null && data.missing === true ? h('div', { className: 'fce-note' }, t('fileTab.missing')) : null,
          data !== null && data.binary === true ? h('div', { className: 'fce-note' }, t('fileTab.binary')) : null,
          data !== null && data.oversized === true
            ? h('div', { className: 'fce-note' }, t('fileTab.oversized', { size: String(data.size ?? '?'), limit: String(data.limit ?? '?') }))
            : null,
          diffState.status === 'loading' ? h('div', { className: 'fce-note' }, t('fileTab.loading')) : null,
          diffState.status === 'error' ? h('div', { className: 'fce-note fce-danger' }, t('fileTab.noDiff')) : null,
          lines.length > 0
            ? h(React.Fragment, null,
              lines.map((line, lineIndex) => h('div', {
                key: lineIndex,
                className: `fce-inline-row fce-inline-${line.type}`,
              },
              h('span', { className: 'fce-inline-no' }, line.no),
              h('span', { className: 'fce-inline-prefix' }, line.prefix),
              h('span', { className: 'fce-inline-text' }, line.text))),
              merged.truncated
                ? h('div', { className: 'fce-note' }, t('fileTab.truncated', { limit: String(data?.lineLimit ?? 5000) }))
                : null)
            : null))
    }

    /* ------------------------------------------------------------------ */
    /* Settings page                                                       */
    /* ------------------------------------------------------------------ */

    /** Absolute path check accepting drive, UNC and POSIX roots. */
    function isAbsolutePath(value) {
      return /^[A-Za-z]:[\\/]/.test(value) || /^\\\\/.test(value) || /^\//.test(value)
    }

    /** Clone a JSON value (the config is plain data). */
    function cloneJson(value) {
      return JSON.parse(JSON.stringify(value))
    }

    /** Settings section for rules, auto-open and revert limits. */
    function SettingsPage(props) {
      const { t, pickDirectory } = props
      const state = useFetch('api/file-control.config', 'config')
      const [draft, setDraft] = useState(null)
      const [status, setStatus] = useState('idle')
      const [error, setError] = useState(null)
      const [addedPath, setAddedPath] = useState('')
      const [addedNote, setAddedNote] = useState('')
      useEffect(() => {
        if (state.status === 'ready' && draft === null) setDraft(cloneJson(state.data.config))
      }, [state.status, draft])
      if (state.status === 'loading') return h('div', { className: 'fce-settings' }, h(StyleTag), h('div', { className: 'fce-note' }, t('panel.loading')))
      if (state.status === 'error') {
        return h('div', { className: 'fce-settings' }, h(StyleTag),
          h('h2', null, t('settings.title')),
          h('div', { className: 'fce-note fce-danger' }, t('settings.loadError', { message: messageOf(state.error) })))
      }
      if (draft === null) return h('div', { className: 'fce-settings' }, h(StyleTag))
      const rules = Array.isArray(draft.protection?.rules) ? draft.protection.rules : []
      const update = (mutator) => {
        setDraft(previous => {
          const next = cloneJson(previous)
          mutator(next)
          return next
        })
        setStatus('idle')
        setError(null)
      }
      const setRule = (index, key, value) => update(next => {
        next.protection.rules[index][key] = value
      })
      const removeRule = (index) => update(next => {
        next.protection.rules.splice(index, 1)
      })
      const addRule = () => {
        const path = addedPath.trim()
        if (path.length === 0) return
        if (!isAbsolutePath(path)) {
          setError(t('settings.invalidPath'))
          return
        }
        if (rules.length >= 100) {
          setError(t('settings.tooMany'))
          return
        }
        if (rules.some(rule => String(rule.path).toLowerCase() === path.toLowerCase())) {
          setError(t('settings.duplicate'))
          return
        }
        update(next => {
          next.protection.rules.push({ path, note: addedNote.trim() })
        })
        setAddedPath('')
        setAddedNote('')
        setError(null)
      }
      const browse = async () => {
        if (typeof pickDirectory !== 'function') return
        try {
          const picked = await pickDirectory()
          if (typeof picked === 'string' && picked.length > 0) setAddedPath(picked)
        } catch (cause) {
          setError(messageOf(cause))
        }
      }
      const save = async () => {
        setStatus('saving')
        setError(null)
        try {
          const response = await postJson('api/file-control.config', { config: draft })
          if (response?.config !== undefined) setDraft(cloneJson(response.config))
          setStatus(response?.pending === true ? 'saved-reload' : 'saved')
        } catch (cause) {
          setStatus('idle')
          setError(t('settings.error', { message: messageOf(cause) }))
        }
      }
      const numberRow = (label, value, min, max, apply) => h('div', { className: 'fce-settings-row' },
        h('span', { className: 'fce-settings-label' }, label),
        h('input', {
          className: 'fce-input',
          type: 'number',
          min,
          max,
          value,
          onChange: event => {
            const nextValue = Number(event.target.value)
            if (Number.isFinite(nextValue)) apply(nextValue)
          },
        }))
      const setNumber = (group, key, value) => update(next => {
        next[group] = next[group] ?? {}
        next[group][key] = value
      })
      return h('div', { className: 'fce-settings' },
        h(StyleTag),
        h('h2', null, t('settings.title')),
        h('div', { className: 'fce-settings-desc' }, t('settings.description')),

        h('h3', null, t('settings.rules')),
        rules.length === 0 ? h('div', { className: 'fce-note' }, t('settings.empty')) : null,
        rules.map((rule, index) => h('div', { className: 'fce-rule', key: `${rule.path}:${index}` },
          h('span', { className: 'fce-rule-path' }, rule.path),
          h('input', {
            className: 'fce-input',
            value: rule.note ?? '',
            placeholder: t('settings.note'),
            'aria-label': t('settings.note'),
            onChange: event => { setRule(index, 'note', event.target.value) },
          }),
          h('button', { type: 'button', className: 'fce-btn fce-btn-danger', onClick: () => { removeRule(index) } }, t('settings.remove')))),
        h('div', { className: 'fce-settings-row' },
          h('input', {
            className: 'fce-input fce-input-grow',
            value: addedPath,
            placeholder: t('settings.addPath'),
            'aria-label': t('settings.addPath'),
            onChange: event => { setAddedPath(event.target.value) },
          }),
          h('button', { type: 'button', className: 'fce-btn', onClick: () => { void browse() } }, t('settings.browse')),
          h('input', {
            className: 'fce-input',
            value: addedNote,
            placeholder: t('settings.note'),
            'aria-label': t('settings.note'),
            onChange: event => { setAddedNote(event.target.value) },
          }),
          h('button', { type: 'button', className: 'fce-btn', onClick: addRule }, t('settings.add'))),
        error !== null ? h('div', { className: 'fce-note fce-danger' }, error) : null,

        h('h3', null, t('settings.mode')),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.mode')),
          h('select', {
            className: 'fce-select fce-select-sm',
            value: draft.protection?.mode ?? 'on',
            onChange: event => { update(next => { next.protection.mode = event.target.value }) },
          },
          h('option', { value: 'on' }, t('settings.modeOn')),
          h('option', { value: 'off' }, t('settings.modeOff')))),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.shellMode')),
          h('select', {
            className: 'fce-select fce-select-sm',
            value: draft.protection?.shellMode ?? 'scan',
            onChange: event => { update(next => { next.protection.shellMode = event.target.value }) },
          },
          h('option', { value: 'scan' }, t('settings.shellScan')),
          h('option', { value: 'deny' }, t('settings.shellDeny')),
          h('option', { value: 'off' }, t('settings.shellOff')))),

        h('h3', null, t('settings.autoOpen')),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.autoOpen')),
          h('select', {
            className: 'fce-select fce-select-sm',
            value: draft.autoOpen ?? 'changes',
            onChange: event => { update(next => { next.autoOpen = event.target.value }) },
          },
          h('option', { value: 'changes' }, t('settings.autoChanges')),
          h('option', { value: 'always' }, t('settings.autoAlways')),
          h('option', { value: 'off' }, t('settings.autoOff')))),

        h('h3', null, t('settings.revertEnabled')),
        h('div', { className: 'fce-settings-row' },
          h('label', null,
            h('input', {
              type: 'checkbox',
              className: 'fce-checkbox',
              checked: draft.review?.revertEnabled !== false,
              onChange: event => { update(next => { next.review.revertEnabled = event.target.checked }) },
            }),
            ' ',
            t('settings.revertEnabled'))),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.maxFiles')),
          h('input', {
            className: 'fce-input',
            type: 'number',
            min: 1,
            max: 500,
            value: draft.review?.maxFiles ?? 50,
            onChange: event => { update(next => { next.review.maxFiles = Number(event.target.value) }) },
          })),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.maxFileBytes')),
          h('input', {
            className: 'fce-input',
            type: 'number',
            min: 4096,
            max: 8388608,
            value: draft.review?.maxFileBytes ?? 524288,
            onChange: event => { update(next => { next.review.maxFileBytes = Number(event.target.value) }) }})),

        h('h3', null, t('settings.limits')),
        h('div', { className: 'fce-settings-row' },
          h('label', null,
            h('input', {
              type: 'checkbox',
              className: 'fce-checkbox',
              checked: draft.review?.selfDiff !== false,
              onChange: event => { update(next => { next.review.selfDiff = event.target.checked }) },
            }),
            ' ',
            t('settings.selfDiff'))),
        numberRow(t('settings.maxSelfDiffLines'), draft.review?.maxSelfDiffLines ?? 4000, 100, 20000,
          value => setNumber('review', 'maxSelfDiffLines', value)),
        numberRow(t('settings.retentionTurns'), draft.retentionTurns ?? 30, 1, 200,
          value => update(next => { next.retentionTurns = value })),
        numberRow(t('settings.retainTurns'), draft.review?.retainTurns ?? 1, 1, 10,
          value => setNumber('review', 'retainTurns', value)),
        numberRow(t('settings.maxMemoryBytes'), draft.review?.maxMemoryBytes ?? 33554432, 1048576, 536870912,
          value => setNumber('review', 'maxMemoryBytes', value)),
        numberRow(t('settings.maxOpenDiffs'), draft.ui?.maxOpenDiffs ?? 3, 1, 20,
          value => setNumber('ui', 'maxOpenDiffs', value)),
        numberRow(t('settings.previewMaxFileBytes'), draft.ui?.maxFileBytes ?? 2097152, 65536, 33554432,
          value => setNumber('ui', 'maxFileBytes', value)),
        numberRow(t('settings.previewMaxFileLines'), draft.ui?.maxFileLines ?? 5000, 100, 100000,
          value => setNumber('ui', 'maxFileLines', value)),

        h('h3', null, t('settings.history')),
        h('div', { className: 'fce-settings-row' },
          h('span', { className: 'fce-settings-label' }, t('settings.historyMode')),
          h('select', {
            className: 'fce-select fce-select-sm',
            value: draft.history?.mode ?? 'full',
            onChange: event => { update(next => { next.history = next.history ?? {}; next.history.mode = event.target.value }) },
          },
          h('option', { value: 'off' }, t('settings.historyOff')),
          h('option', { value: 'diffs' }, t('settings.historyDiffs')),
          h('option', { value: 'full' }, t('settings.historyFull')))),
        numberRow(t('settings.historyTurns'), draft.history?.turns ?? 1, 1, 20,
          value => setNumber('history', 'turns', value)),
        numberRow(t('settings.historyMaxFiles'), draft.history?.maxFiles ?? 50, 1, 500,
          value => setNumber('history', 'maxFiles', value)),
        numberRow(t('settings.historyMaxFileBytes'), draft.history?.maxFileBytes ?? 524288, 4096, 8388608,
          value => setNumber('history', 'maxFileBytes', value)),
        numberRow(t('settings.historyMaxDiffBytes'), draft.history?.maxDiffBytes ?? 1048576, 4096, 16777216,
          value => setNumber('history', 'maxDiffBytes', value)),
        numberRow(t('settings.historyMaxTurnBytes'), draft.history?.maxTurnBytes ?? 4194304, 65536, 67108864,
          value => setNumber('history', 'maxTurnBytes', value)),
        numberRow(t('settings.historyMaxSessionBytes'), draft.history?.maxSessionBytes ?? 33554432, 1048576, 536870912,
          value => setNumber('history', 'maxSessionBytes', value)),
        h('div', { className: 'fce-note' }, t('settings.historyHint')),

        h('div', { className: 'fce-settings-row' },
          h('button', {
            type: 'button',
            className: 'fce-btn fce-btn-primary',
            disabled: status === 'saving',
            onClick: () => { void save() },
          }, status === 'saving' ? t('settings.saving') : t('settings.save')),
          status === 'saved' ? h('span', { className: 'fce-status' }, t('settings.saved')) : null,
          status === 'saved-reload' ? h('span', { className: 'fce-status' }, t('settings.savedReload')) : null),
        h('div', { className: 'fce-note' }, t('settings.hint')))
    }

    /* ------------------------------------------------------------------ */
    /* Automatic opening                                                   */
    /* ------------------------------------------------------------------ */

    /**
     * Watch the on-screen session's committed event window. Only a `turn/end`
     * appended while this plugin is attached can open the panel; historical
     * turns mounted later never trigger.
     */
    function installAutoOpen(ctx) {
      ctx.effect(() => {
        let detach = () => {}
        let retryTimer = null
        const opened = new Map()
        const maybeOpen = async (sessionId, turn) => {
          if (opened.get(sessionId) === turn) return
          if (ctx.sidebarRight.mounted.getSnapshot() !== sessionId) return
          let data
          try {
            data = await fetchTurns(sessionId, true)
          } catch {
            return
          }
          const autoOpen = data?.policy?.autoOpen ?? 'changes'
          if (autoOpen === 'off') return
          const entry = (data.turns ?? []).find(item => item.turn === turn)
          if (entry === undefined) return
          if (autoOpen === 'changes' && !changesOf(entry)) return
          if (autoOpen === 'always' && activityOf(entry) === 0) return
          opened.set(sessionId, turn)
          try {
            ctx.sidebarRight.openTab(KIND, { params: { turn } })
          } catch {
            // The column may not be mounted yet; the user can open the tab.
          }
        }
        const attach = () => {
          detach()
          detach = () => {}
          if (retryTimer !== null) {
            clearTimeout(retryTimer)
            retryTimer = null
          }
          const sessionId = ctx.sidebarRight.mounted.getSnapshot()
          if (sessionId === undefined || sessionId === null) return
          let binding
          try {
            binding = ctx.sessions.binding(sessionId)
          } catch {
            binding = undefined
          }
          if (binding === undefined || binding.eventSource === undefined) {
            // The binding may be minted a moment after the Sidebar seats mount.
            retryTimer = setTimeout(attach, 500)
            return
          }
          let lastSeq = -1
          const initial = binding.eventSource.getSnapshot()
          for (const entry of initial?.entries ?? []) {
            if (entry.type === 'event') lastSeq = Math.max(lastSeq, entry.event.seq)
          }
          detach = binding.eventSource.subscribe(() => {
            const window = binding.eventSource.getSnapshot()
            const ended = []
            for (const entry of window?.entries ?? []) {
              if (entry.type !== 'event') continue
              const seq = entry.event.seq
              if (seq <= lastSeq) continue
              lastSeq = seq
              if (entry.event.type === 'turn/end') ended.push(entry.event.data.turn)
            }
            for (const turn of ended) void maybeOpen(sessionId, turn)
          })
        }
        const offMounted = ctx.sidebarRight.mounted.subscribe(attach)
        const offList = ctx.sessions.list.subscribe(attach)
        attach()
        return () => {
          if (retryTimer !== null) clearTimeout(retryTimer)
          offMounted()
          offList()
          detach()
        }
      }, 'file-control-engine: automatic opening')
    }

    /* ------------------------------------------------------------------ */
    /* Plugin body                                                         */
    /* ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'sessions', 'uiWorkspace'],
      apply,
      // Namespaced render surface for the plugin's own offline smoke tests.
      __test: { PanelBody, FilePanel, FileRow, buildMergedRows, inlineMergedRows, DiffView, ReviewBar, TurnTailChip, summaryCountsOf, SettingsPage, PluginRowSettings },
    }

    /** Register every contribution and the automatic-opening controller. */
    function apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, DICT), 'file-control-engine: dictionaries')
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: PACKAGE,
          kind: KIND,
          priority: 'extension',
          title: () => t('tab.title'),
          guide: [{
            id: KIND,
            order: 900,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
          }],
        }), 'file-control-engine: tab type')
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: `${PACKAGE}:file`,
          kind: FILE_KIND,
          priority: 'extension',
          title: () => t('fileTab.title'),
          guide: [],
        }), 'file-control-engine: file tab type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: PACKAGE,
          locale: NS,
          inject: () => ({
            openFileTab: (turn, index) => {
              ctx.sidebarRight.openTab(FILE_KIND, { params: { turn, index } })
            },
          }),
        }, PanelBody)), 'file-control-engine: tab body')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: `${PACKAGE}:file`,
          locale: NS,
        }, FilePanel)), 'file-control-engine: file tab body')
        ctx.effect(() => ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: PACKAGE,
          order: 40,
          locale: NS,
          inject: () => ({
            openPanel: turn => { ctx.sidebarRight.openTab(KIND, { params: { turn } }) },
          }),
        }, TurnTailChip)), 'file-control-engine: turn-tail chip')
        ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: KIND,
          order: 60,
          locale: NS,
          label: () => t('settings.title'),
          inject: () => ({
            pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
          }),
        }, SettingsPage)), 'file-control-engine: settings page')
        ctx.effect(() => ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: KIND,
          order: 60,
        }, SettingsIcon)), 'file-control-engine: settings icon')
        // rc.5's Plugins page renders a row's configuration from this keyed
        // slot; registering it adds the row's "Configure" control and page.
        ctx.effect(() => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: `${PACKAGE}#file-control-engine`,
          locale: NS,
          inject: () => ({
            pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
          }),
        }, PluginRowSettings)), 'file-control-engine: plugin row config')
        installAutoOpen(ctx)
    }
  },
})
