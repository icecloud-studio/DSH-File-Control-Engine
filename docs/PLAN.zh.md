# 文件管控引擎（File control engine）开发规划

| 项 | 内容 |
|---|---|
| 文档编号 | FCE-PLAN-001 |
| 版本 | 1.1 |
| 日期 | 2026-11-20 |
| 状态 | 已实现；在 DSH 0.2.2-rc.5 上复验 |
| 关联文档 | [功能需求](./REQUIREMENTS.zh.md)、[进度清单](./PROGRESS.zh.md)、[升级评估](./UPGRADE.zh.md)、[README](../README.md) |
| 目标运行版本 | DeepSeek Harness `0.2.2-rc.5`（Windows / Web GUI）；兼容 `0.2.2-rc.3` 起的同系列 |

---

## 1. 命名与交付物

| 项 | 值 |
|---|---|
| 中文名 | 文件管控引擎 |
| 英文名 | File control engine |
| 包名 | `@local/dsh-file-control-engine` |
| Host 行 id | `file-control-engine` |
| 右侧栏 kind / 类型 id | `file-control-engine` |
| Client locale 命名空间 | `fileControl` |
| 工作目录 | `E:\Users\dsh\dsh_plugin_file_mgr` |
| 形态 | 无构建、无第三方依赖的纯 JS bundle（Host ESM + 浏览器 ModuleLoader 工厂） |

交付：三份文档 + README、可用插件、安装与验证报告（PROGRESS 勾选 + 最终回复中的验证结论）。

---

## 2. 同类插件排查与定位

排查依据：本机 profile 的 `plugin_manager list_plugins` / `list_bundles`；DSH 自带包源码；社区检索（外部信息仅作事实参考，不复制代码）。

**本机已装插件**：`dsh-ppt-studio`、`dsh-whale-widget`、`dsh-moli`、`@local/coach-mode`、`dsh-video-skin`、`@local/dsh-wishing-engine`，以及若干停用的界面插件——均无文件读取追踪或读取守卫。

**DSH 自带/官方可装**：

- `@deepseek-ai/dsh-workspace-changes`：每回合 git 快照 + 文件工具整文件捕获，产出 `workspace/changes` 事件、`summary(sessionId, seq)`、`diff(sessionId, seq, index, signal)`。
- `@deepseek-ai/dsh-client-ui-deliverables`：对话内「改动文件」卡片 + 右侧栏 `changes-review` 页签；**只在点击时打开，不自动打开**。
- `ctx.worktrees`：Git worktree 隔离与清理，不是回合回滚。
- 官方 `dsh-experimental-auto-review`：按工具调用的 LLM 审批（Auto 权限），不展示 diff、非路径规则。
- 沙箱：Windows ACL 与 `fs-sandbox` 均**只限制写**，读直通；没有读侧钩子。

**社区插件**（README 摘要，外部信息）：

| 插件 | 重叠能力 | 关键事实 |
|---|---|---|
| [dsh-file-shield](https://github.com/Yazzyk/dsh-file-shield) | 读取/搜索/写入/编辑拦截 | `pre-execute` deny，`FS_PERMISSION_DENIED`；read/read_image/write/edit/str_replace_editor/grep/glob、shell path+command、结果剔除；glob/相对规则；三级规则；GUI 选择；volatile 配置；系统提示 |
| [dsh-diff-review](https://github.com/wyk4447/dsh-diff-review) | 写前审批 | 异步暂停 + 右侧栏 diff + 接受/拒绝；超时/无面板放行；命令形状识别；每会话待审队列 |
| [dsh-guard](https://github.com/KouzakiUmi/dsh-guard)（dsh-audit-rollback） | 前像捕获、审计、会话内恢复 | 「已修改文件」页签差异预览 + 二次确认恢复；CLI 按轮回滚；可选 git 影子快照 |
| [dsh-permgate](https://www.npmjs.com/package/@mrweicodes/dsh-permgate) | 分工具类别审批 | 读取文件/图片、编辑、子代理等八类审查 |
| [dsh-pwsh-guard](https://socket.dev/npm/package/dsh-pwsh-guard) | shell 文本读取拦截 | 引导模型改用 read/grep/glob |
| [dsh-fileguard](https://github.com/Wldpm/dsh-fileguard) | 危险删除/写入拦截 | 审批 + 状态目录保护 |

**结论与取舍**：

1. **不做**「最强读取屏蔽」：shield 已完整实现且更成熟；本插件守卫只做精简版（路径规则、必拦矩阵、shell 扫描、系统提示、拦截审计），可整体关闭。
2. **不做**预写拦截：diff-review 已实现，复杂度高。
3. **不做**持久审计/CLI 回滚：audit-rollback 已实现；本插件只做**最新回合**的保留/撤销。
4. **做**生态空白：回合级读取清单 + 自动打开 + 统一面板 + 拦截审计。

---

## 3. 已核实的关键契约（DSH 0.2.2-rc.5）

路径相对 `E:\Program Files\deepseek_harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`。

| 能力 | 契约 / 依据 |
|---|---|
| 右侧栏页签 | 两阶段注册：`ctx.sidebarRightTabs.register({ id, kind, title, guide?, priority? })`（`dsh-client-ui-sidebar-right/src/client/tab-registry.ts:94-139,253-281`）；body 注册 `{ name:'sidebar.right.pane.tab', key: id }`，调度键是 `definition.id`（`src/client/shell/SidebarRight.tsx:221`） |
| 打开/聚焦 | `ctx.sidebarRight.openTab(kind, { params })` 在一次提交里展开整列并聚焦（`src/client/service.ts:216-298`、`stores.ts:406-408`）；仅当 `mounted.getSnapshot() === sessionId`（`service.ts:226,854-864`）；不要用 `ctx.layout.openRightbar()` 展开 |
| 页签 body props | 会话标准 props：`sessionId`、`useTabInfo()`、`useSessions`、`useSession`、`useProjection`、`useContextMenu`、`t`（`dsh-client-ui-session/src/client/index.ts:152-187,266-279`；`ui-deliverables/src/client/ReviewTab.tsx:43-45`） |
| 轮末信号 | 客户端 `ctx.sessions.binding(sessionId).eventSource` 为可订阅的连续事件窗口（append 同步发布）；`SessionEventWindow { entries, hasMore, revision, change }`（`dsh-api-session-controller/src/client/contract/events.ts:108-117`） |
| 回合数据 | Host `session/event` 折叠：`turn/start {turn}`、`turn/end {turn,reason}`、`tool/call {turn,step,callId,name,arguments}`、`tool/result {turn,step,message,error?,meta?}`、`workspace/changes {turn}`（`dsh-session/src/types.ts:287-436`、`dsh-workspace-changes/src/types.ts`） |
| 回放 | `ctx.sessions.get/list()`；`session.snapshotEvents(0, session.seq)`（`dsh-session/src/index.ts:745-768`；API 标注 deprecated，仍可用，代码中注明） |
| 当前轮 | `ctx.agents.turnBoundaryOf(session).lastTurn`（`dsh-agent/src/types.ts:67-76`） |
| 改动真值 | `ctx.workspaceChanges.summary(sessionId, seq)` / `.diff(sessionId, seq, index, signal)`（`dsh-workspace-changes/src/index.ts:116-131,145-187`）；`WorkspaceFileDiff` 的 `hunks[].lines` 以 `+`/`-`/` ` 开头 |
| 设置页 | rc.5：`plugins.row.config`（key `<package>#<row>`）在插件行提供「配置」页；顶层 `settings.section` + `settings.section.icon` 保留；配置保存仍走自有路由 + `configEditor.edit`。依据 `dsh-client-ui-plugin-manager/src/client/slot-contract.ts`、`config-ledger.ts` |
| 浏览器通道 | `ctx.connection.fetch.register({ path, methods, requestBody:'buffered', fetch })`（`ui-deliverables/src/present-open.ts:20-54`）；客户端 `fetch('api/…')` 文档相对路径 |
| 拦截 | `ctx.tools.guard(fn)` 同步、单调、按 agent scope 继承（`dsh-tools/src/index.ts:379-401`、`contracts.ts:402-418`）；`tools/pre-execute` 可异步（`dsh-tools/src/events.ts:18`）；模型看到 `Error: <reason>`，`info` 持久但不进模型（`pipeline.ts:200-230`、`contracts.ts:271-276`） |
| 路径 | 异步 `ctx.fs.resolve(path,{cwd,signal})`、同步 `ctx.fs.contains(a,b)`/`processPath`（`dsh-fs/src/index.ts:149-190`）；同步 `ctx.workingDirectory.get(session)`（`dsh-working-directory/src/index.ts:141-143`） |
| 撤销原语 | `ctx.fs.writeText(target, text, expected?: FsWriteIntent)`、`editText`、`deleteFile(target, expected?: {version})`（`dsh-fs/src/index.ts`）；版本冲突可检测 |
| 配置 | `ctx.configEditor.edit(entry, change)`（`dsh-config-editor`）；`ctx.fiber.entry` |
| 命令 | `ctx.commands.register({ name, description, handler })`，用户输入 `/sentinel` 触发（`dsh-commands/src/index.ts:41-78`） |
| 系统提示 | `ctx.systemPrompt.section({ name, order, text })`（`dsh-system-prompt/src/index.ts:53-76`） |
| 主题 token | `--dsw-alias-bg-base/layer-1/layer-2/overlay`、`border-l1/l2`、`label-primary/secondary`、`state-error/success/warn-primary`、`brand-primary`（运行中 Theme 检查结果） |
| 沙箱事实 | Windows ACL 只限制写（`dsh-sandbox-windows-acl/src/index.ts:26-28`）；`fs-sandbox` 读直通（`src/index.ts:6-8`）；无 `fs/read-intent` |

**环境阻塞**：当前 `pwsh` 因工作区 ACL 授权失败（`SetNamedSecurityInfoW Win32 5`）不可用。M1 第一步按 `diagnose-windows-sandbox-acl` 技能申请一次审批修复 `E:\Users\dsh\dsh_plugin_file_mgr`。若审批被拒，降级为仅静态审查 + 安装后人工验证，并在验证报告中记录。

---

## 4. 架构与数据流

```
┌──────────────── Host（index.js + src/host/*）────────────────┐
│  事件折叠器 Ledger                                          │
│    session/event ─┬─ turn/start        建回合                │
│                   ├─ tool/call         分类入账              │
│                   ├─ tool/result       回填 ok/denied       │
│                   ├─ workspace/changes 记录 seq              │
│                   └─ turn/end          冻结 afterVersion     │
│    插件装载 / agent/created / 路由命中 → snapshotEvents 回放 │
│  合并器 Merge：workspaceChanges.summary + 工具足迹 → FileRow │
│  撤销捕获 Capture：pre-execute 首次前像 + 轮末版本冻结       │
│  路由 Routes（connection.fetch）：turns/turn/diff/config/…   │
│  守卫 Guard：tools.guard + tools/pre-execute + 系统提示段    │
│  用户入口：设置页保存端点、/sentinel 命令                    │
└──────────────────────────────┬───────────────────────────────┘
                               │ 认证同源 fetch
┌──────────────── Client（client.js，单文件）──────────────────┐
│  标签类型 + body                                             │
│  自动打开控制器：mounted + eventSource 扫描 turn/end         │
│  turnTail 芯片：复用 /turns 缓存                             │
│  设置页：规则表格 / 模式 / 撤销上限                          │
└──────────────────────────────────────────────────────────────┘
```

数据流：模型工具调用 → 守卫（拒/放）→ 持久事件 → 账本 → 路由/事件 → 面板与自动打开。面板与守卫解耦：面板数据缺失不影响守卫，守卫关闭也不影响面板。

---

## 5. 数据模型（Host 内存）

```ts
type SessionLedger = {
  sessionId: string
  cwd?: string
  lastSeq: number
  turns: Map<number, TurnRecord>
  order: number[]                 // 回合顺序，便于裁剪
}

type TurnRecord = {
  turn: number
  startedAt: number
  ended: boolean
  reads: Touch[]
  writes: Touch[]
  deletes: Touch[]
  searches: SearchTouch[]
  shell: ShellTouch[]
  others: OtherTouch[]
  denied: DenialTouch[]
  changesSeq: number | null
  truncated: boolean
  review?: ReviewState
}

type Touch = { path: string; display: string; via: string; seq: number; ok: boolean }
type SearchTouch = { tool: 'grep'|'glob'; pattern: string; path?: string; seq: number; ok: boolean }
type ShellTouch = { command: string; workdir?: string; seq: number; ok: boolean }
type DenialTouch = { tool: string; path: string; rule: string; seq: number }
type OtherTouch = { tool: string; path?: string; seq: number; ok: boolean }

type FileRow = {
  path: string; display: string
  ops: ('read'|'write'|'edit'|'delete'|'search')[]
  read: boolean; changed: boolean
  added: number; deleted: number
  index?: number; binary?: boolean; oversized?: boolean; blocked?: boolean
}

type CaptureEntry = {
  path: string
  before: string | null        // null = 回合前不存在
  beforeVersion?: string
  kind: 'text' | 'skip-binary' | 'skip-large' | 'skip-limit' | 'skip-memory' | 'skip-failed' | 'skip-directory'
  afterVersion?: string
  afterExists?: boolean
}

type ReviewState = {
  status: 'pending'|'kept'|'reverted'|'partial'
  captured: CaptureEntry[]
  nonRevertible: { path: string; reason: string }[]
  conflicts?: { path: string; reason: string }[]
}
```

容量与裁剪：

- 每会话保留 `retentionTurns`（默认 30，上限 200）个回合；超出丢最旧。
- 每回合 `reads+writes+deletes ≤ 500`、`shell ≤ 100`、`denied ≤ 100`、`others ≤ 100`；超限置 `truncated`。
- 捕获：每回合最多 `review.maxFiles`（默认 50），单文件 `review.maxFileBytes`（默认 512 KiB），仅 UTF-8 文本；超限记录 `skip-*` 原因。
- 前像只保留最近 `review.retainTurns`（默认 1）轮；每会话前像总内存受 `review.maxMemoryBytes`（默认 32 MiB）约束，超限记录 `skip-memory`。
- 已完成回合最近 `history.turns`（默认 1）轮落盘；单轮/单会话受 `history.maxTurnBytes` / `maxSessionBytes` 约束，diff 先于前像被裁剪。
- 会话销毁（`session/disposed`）时释放账本与捕获。

---

## 6. HTTP 契约

所有路由经 `ctx.connection.fetch.register`，认证栅栏内；响应 `cache-control: no-store`；错误统一 `{ error: { code, message } }`。

| 方法 | 路径 | 参数 | 响应 |
|---|---|---|---|
| GET | `api/file-control.turns` | `sessionId` | `{ sessionId, latestTurn, turns:[{turn,ended,reads,writes,deletes,searches,shell,denied,changed,changedFiles,readFiles,blockedFiles,persisted?}], policy:{autoOpen,protection,review,history,ui,retentionTurns} }`；非 live 会话回退到持久化历史 |
| GET | `api/file-control.turn` | `sessionId, turn` | `{ turn, ended, ...TurnRecord, changed:{seq,files,total,added,deleted}|null, files:FileRow[], review, truncated, degraded:[] }`；无 live summary 时用持久化 payload |
| GET | `api/file-control.diff` | `sessionId, turn, index` | `WorkspaceFileDiff`；live 不可用时读持久化 diff；无数据 409 |
| GET | `api/file-control.file` | `sessionId, turn, index` | `{turn,index,path,display,mark,size,content?,missing?,binary?,oversized?,limit?}`；用于独立「文件与 diff」标签；`ui.maxFileBytes` 限制整文件预览 |
| GET | `api/file-control.config` | — | `{ config }` |
| POST | `api/file-control.config` | `{ config }` | 校验 + `configEditor.edit`；无 editor 501，被覆盖 409，非法 400 |
| POST | `api/file-control.review/preview` | `{ sessionId, turn }` | `{ files:[{path,display,action:'restore'|'delete',added,deleted}], conflicts, nonRevertible }`（不改文件） |
| POST | `api/file-control.review/keep` | `{ sessionId, turn }` | `{ review }` |
| POST | `api/file-control.review/revert` | `{ sessionId, turn }` | `{ status, results:[{path,ok,error?}] }`；冲突 409 `FILE_CONTROL_REVERT_CONFLICT` |

约束：

- `sessionId` 必须命中账本或可回放的活会话；否则 404 `FILE_CONTROL_SESSION_NOT_LIVE`。
- `turn` 必须是已存在的回合；`diff.index` 只允许该回合 summary 的下标。
- `revert` 仅允许最新已结束回合、会话空闲、版本匹配、路径不在保护规则内。
- 路由不向模型暴露，模型也无法触发。

---

## 7. Host 实现设计

### 7.1 文件结构

```
index.js                  # 组装：apply(ctx, config)、可选注入、模块装配
src/host/
  config.js               # Config schema、默认值、校验、运行时读取
  rules.js                # 规则解析/归一化/匹配（纯函数，可单测）
  ledger.js               # 事件折叠、回放、容量、去重
  classify.js             # tool/call 参数 → 读/写/删/搜索/shell/other（纯函数）
  merge.js                # workspaceChanges 摘要 + 足迹 → FileRow（纯函数）
  routes.js               # connection.fetch 路由与参数校验
  capture.js              # 撤销前像捕获、版本冻结、冲突判定
  guard.js                # tools.guard + tools/pre-execute + shell/mcp 扫描
  prompt.js               # 系统提示段
  command.js              # /sentinel
  save.js                 # 配置保存（configEditor）
  util.js                 # 路径归一化、JSON、截断、时间
```

### 7.2 注入

```js
export const inject = ['tools', 'fs', 'workingDirectory', 'systemPrompt', 'sessions', 'agents']
// 可选：
ctx.inject(['connection', 'configEditor', 'workspaceChanges'], (c) => { /* 路由、保存、改动真值 */ })
```

- 守卫与提示必须无条件装配（无 `connection` 也可用）。
- `workspaceChanges` 缺失时合并层退化为工具足迹。
- `configEditor` 缺失时设置页与 `/sentinel` 报「本 profile 无法保存配置」。

### 7.3 事件折叠（ledger.js）

- `apply` 顶层创建 `Map<sessionId, SessionLedger>` 与 `WeakMap<session, ledger>`。
- `ctx.on('session/event', (session, event) => fold(event))`；`fold` 对 `event.seq <= lastSeq` 去重。
- 回放：`ensure(session)` 读取 `session.snapshotEvents(0, session.seq)` 逐条 fold；在插件 apply 时对 `ctx.sessions.list()` 全部 ensure；`agent/created` 时 ensure；路由命中未建账会话时 ensure。
- 回合对象在 `turn/start` 创建；`tool/call` 分类入账并按 `callId` 暂存待配对；`tool/result` 回填 `ok`（`error !== undefined` 视为失败）并识别本插件拒绝码 `PROTECTED_PATH` → 移入 `denied`。
- `workspace/changes` 记录 `changesSeq`。
- `turn/end` 标记结束、冻结 `afterVersion`（若有捕获），并计算不可撤销项（summary 中未捕获的改动）。
- `session/disposed` 释放账本与捕获。

### 7.4 分类（classify.js）

从 `tool/call.arguments`（JSON 字符串）解析；解析失败记为 `other`（`tool`、截断原文）。分类表：

| 工具 | 提取 | 归入 |
|---|---|---|
| `read`、`read_image` | `file_path` | reads |
| `write` | `file_path` | writes（via `write`） |
| `edit` | `file_path` | writes（via `edit`） |
| `apply_patch` | `input` 中 `*** Add File:`/`*** Update File:`/`*** Delete File:`/`*** Move to:` | writes / deletes |
| `str_replace_editor` | `command`、`path` | `view` → reads；`create`/`str_replace`/`insert` → writes |
| `grep`、`glob` | `pattern`、`path`、`include` | searches |
| `pwsh`、`bash` | `command`、`workdir` | shell（命令截断 300 字符） |
| `terminal_open` | `cwd` | others |
| `terminal_send` | `text` | shell |
| `office_*` | `input` | others（路径） |
| `present` | `files[].path` | others（仅元数据） |
| 其他（MCP 等） | 递归扫描字符串参数中的绝对路径/工作区前缀，最多 20 条 | others |

### 7.5 合并（merge.js）

1. 以 `workspaceChanges.summary(sessionId, changesSeq)` 为基准生成 `FileRow`（`added/deleted/binary/oversized/index`）。
2. 用工具足迹补齐：读取-only 路径、失败尝试、被拦截路径。
3. 路径归一化：绝对化（相对 cwd）、`\` 统一、Windows 小写比较、去尾分隔符；绝对路径与 `display` 同时保留。
4. 删除标记：`apply_patch` 删除、或 summary diff `after === false`（在打开 diff 时补充）；summary 不可用时按工具足迹推断 `M/A/D/R`。
5. 降级标记：`non-git`、`no-workspace-changes`、`session-not-live`、`truncated`。

### 7.6 守卫（guard.js）

**同步词法兜底**（`ctx.tools.guard`）：

- 遍历 `exec.arguments` 的所有字符串值（深度 ≤ 6，长度 ≤ 4000），以及命令文本；
- 与规则做路径前缀匹配（大小写不敏感、分隔符归一、`~` 展开、`..` 归一，但不做真实 realpath）；
- 命中返回 `{ reason, info: { name:'ProtectedPathDeniedError', code:'PROTECTED_PATH' } }`；
- 无规则时直接返回 `undefined`（零开销）。

**异步权威校验**（`ctx.on('tools/pre-execute', ...)`）：

- 仅对命中矩阵的工具执行；先跑一次同步匹配，未命中且有路径候选时，解析候选与规则目标：
  `ctx.fs.resolve(candidate, { cwd })`、`ctx.fs.contains(protectedTarget, candidateTarget)`；
- 规则目标解析结果按绝对路径缓存；规则变更时清空缓存；解析失败回退词法结果；
- 返回 `{ kind:'deny', reason, info }`；否则 `next()`。

**shell**：

- `scan`：从命令文本提取候选 token（引号剥离、`~`/`$HOME`/`%USERPROFILE%` 展开、`cd` 跟随、绝对规则字面查找），逐个匹配；`workdir` 也匹配；
- `deny`：存在规则时拒绝所有 shell 工具调用（文案说明策略）；
- `off`：跳过；
- 文档明确：变量拼接/编码命令可绕过，非安全边界。

**mcp/其它**：对字符串参数做同样的路径扫描；命中即拒。

**拒绝文案**（模型看到的完整文本）：

```
[protected: <display> is inside a location protected by the user's File control engine policy]
Every tool and subagent is denied access to this location. Do not retry through another tool (read/search/shell/terminal/MCP), a symlink, a copied or encoded path, or a different spelling. If you need this data, ask the user to unblock it in Settings → File control engine.
```

写入/编辑类使用 `[... is protected ...]` + 相同的第二段；grep/glob 额外提示「改用不包含保护路径的显式 path」。

**记录**：拒绝时同步写入账本 `denied`（用 `ctx.agents.turnBoundaryOf(session).lastTurn` 定位回合；调用对象上的 turn 不可得）。

### 7.7 系统提示（prompt.js）

`ctx.systemPrompt.section({ name:'file-control-engine', order: 500, text: () => rules.length ? 文本 : '' })`。文本包含：

- 受保护路径列表（`path （note）`）；
- shell 策略描述；
- 明确要求：不要尝试绕过、不要请子代理代读、需要内容时请用户在设置中解除；
- 仅列路径，不列文件内容。

### 7.8 捕获与撤销（capture.js）

- 在 `pre-execute` 中（只对文件工具、且规则放行后）：
  - `ctx.fs.resolve(path, { cwd })` → `stat` → 若存在且为文件、大小 ≤ 上限、UTF-8 可读 → `readText` 存 `before`；不存在 → `before:null`；否则记录 `skip-*`。
  - 每回合每路径只捕获一次；最多 `maxFiles`。
- `turn/end`：对每个捕获路径 `stat` 冻结 `afterVersion`；`workspaceChanges.summary` 中存在但未捕获的改动 → `nonRevertible`（原因：shell/其他来源）。
- `preview`：读取每个捕获路径当前 `stat`，与 `afterVersion` 比较；不匹配 → 冲突；路径命中保护规则 → 冲突/拒绝；返回恢复计划。
- `revert`：校验（最新回合、会话空闲、无冲突、路径非保护）→ 逐文件：
  - `before !== null`：`writeText(target, before, { version: currentVersion })`；
  - `before === null`：`deleteFile(target, { version: currentVersion })`；
  - 记录结果；成功后 `ReviewState.status='reverted'`；部分失败 `partial` 并保留可重试项。
- `keep`：`status='kept'`，不改文件。
- 捕获文本在内存中保存；会话销毁或插件卸载释放。最近 `review.retainTurns` 轮的前像在 `turn/end` 冻结后仍保留，供即时审查；更早的前像释放。`history.mode='full'` 时最近轮的 captures 另落盘（见 7.8.1）。
- `turn/end` 后异步把该轮 payload（files/counts/diffs/review captures）写入 `$DSH_HOME/state/file-control-engine/history/<session>/turn-<n>.json`；默认只保留 1 轮，受 `history.*` 上限裁剪。重启后 `preview`/`revert` 用持久化 captures，并重新校验当前版本。

### 7.8.1 落盘历史（history.js）

- 每轮一个 JSON 文件，原子写入；`history.mode` = `off` / `diffs` / `full`。
- `full` 才保存前像（可重启后撤销）；`diffs` 只保存 summary/files/读取活动与 diff。
- `turn/end` 时等待 capture 的 `frozen` promise，确保 `afterVersion`/`afterExists` 已写入。
- 读取：live 但 summary 不可用、或会话非 live 时，`/turns`、`/turn`、`/diff` 回退到持久化 payload；`preview`/`keep`/`revert` 优先 live captures，否则用持久化 captures。
- 裁剪：单文件 `maxFileBytes`、单 diff `maxDiffBytes`、单轮 `maxTurnBytes`、每会话 `maxSessionBytes`、保留轮数 `turns`；先丢 diff，再裁前像，超会话上限则不写。

### 7.8.2 自算 diff（textdiff.js）

- `turn/end` 冻结前像后，只对**有前像且不在 workspace summary** 的文本文件读取当前内容，按 common prefix/suffix 生成单 hunk 的粗粒度 diff（O(n)，受 `review.maxSelfDiffLines` 限制）。
- 索引从 summary 文件数之后分配；`mergeTurn` 把这些行的 `index`/`added`/`deleted` 与 `selfDiff` 标记补上。
- `/diff` 优先返回 `record.selfDiffs` 的条目；历史 payload 同时保存自算 diff，重启后仍可展开。
- 不扫描工作区、不读没有前像的文件；shell/MCP 单独改动仍无 diff。

### 7.8.3 按文件审批

- 每个改动文件有 `review.decisions`（pathKey → `kept|reverted|failed`）；整体状态由待决定/全部保留/全部撤销/混合推导。
- `POST /api/file-control.review/file` 只处理一个文件：keep 只写决策；revert 重新 stat、校验版本与保护路径，只应用该文件的 plan。
- 面板 FileRow 显示「保留此文件 / 撤销此文件」；无前像的文件禁用撤销并给出原因。
- 决策进入历史 payload，重启后按文件审批仍可用。

### 7.9 配置与保存（config.js / save.js）

- `Config` 用 schemastery 描述（`protection`、`autoOpen`、`retentionTurns`、`review`、`history`、`ui`）；`apply` 内做值校验（枚举、范围、路径非空）。所有数值上限在设置页可改，`ui.maxFileBytes` 控制独立文件标签的整文件预览上限。
- 运行时读取兼容 volatile：`const policy = typeof config.protection?.get === 'function' ? config.protection.get() : config.protection`。
- 保存：`ctx.configEditor.edit(ctx.fiber.entry, () => candidate)`；捕获异常并返回结构化错误（无 entry、被覆盖、校验失败）。
- `/sentinel` 与设置页共用 `saveConfig(candidate)`。

### 7.10 路由（routes.js）

- 仅在 `connection` 可用时注册；使用 `new URL(request.url).searchParams` 取参；全部参数校验（数字、范围、非空）。
- 路由内不 `throw` 到框架；统一 `Response.json({ error }, { status })`。
- `diff` 只接受 `turn` 对应的 `changesSeq`；`workspaceChanges` 缺失返回 409 带 `FILE_CONTROL_DIFF_UNAVAILABLE`。

---

## 8. Client 实现设计（client.js 单文件）

### 8.1 模块结构（同文件内分区）

```
常量与字典（en/zh）
工具函数：fetchJson、useRoute、路径显示、计数
共享缓存：turnsBySession（订阅式简单 store）
组件：PanelBody、DiffView、FileList、ReviewBar、ConfirmDialog、TurnTailChip、SettingsPage
apply(ctx)：locale 注册、页签类型、body、turnTail、设置页、自动打开控制器
```

### 8.2 页签名与 body

- `ctx.sidebarRightTabs.register({ id: PACKAGE, kind: PACKAGE, priority: 'extension', title: address => t('tab.title', { turn }), guide: [{ id, order: 900, title, description }] })`（页类型无 `patterns`，按 kind 打开）。
- body 注册：`ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name:'sidebar.right.pane.tab', key: PACKAGE, locale: NS }, PanelBody))`。
- `PanelBody` 使用 `useTabInfo()` 读取 `tab.navigation.params.turn` 与 `revision`；内部 `useState` 记住用户选择的回合，`revision` 变化时应用新参数。

### 8.3 数据加载

- `useRoute(url)`：`{ state:'loading'|'ready'|'error', data, error }`，带 AbortController 与简单内存缓存（`Map<url, data>`）。
- `/turns` 每会话一次；`/turn` 按 `(sessionId, turn)` 缓存；`/diff` 按 `(sessionId, turn, index)` 懒加载，展开文件时请求。
- 轮末自动打开后触发一次 `/turns` 刷新（保证计数最新）。

### 8.4 自动打开控制器

```js
ctx.effect(() => {
  let detach = () => {}
  const attach = () => {
    detach()
    const id = ctx.sidebarRight.mounted.getSnapshot()
    if (!id) return
    const binding = ctx.sessions.binding(id)
    if (!binding) return
    let lastSeq = -1
    const onEvent = () => {
      const win = binding.eventSource.getSnapshot()
      const fresh = win.entries
        .filter(e => e.type === 'event' && e.event.seq > lastSeq)
        .map(e => e.event)
      lastSeq = Math.max(lastSeq, ...win.entries.filter(e => e.type === 'event').map(e => e.event.seq))
      const ended = fresh.filter(e => e.type === 'turn/end')
      for (const e of ended) void maybeOpen(id, e.data.turn)
    }
    detach = binding.eventSource.subscribe(onEvent)
    onEvent()
  }
  const off = ctx.sidebarRight.mounted.subscribe(attach)
  const offList = ctx.sessions.list.subscribe(attach)
  attach()
  return () => { off(); offList(); detach() }
})
```

- `maybeOpen(sessionId, turn)`：读取配置 `autoOpen`；GET `/turn`；`changes` 模式要求存在 `changed` 文件；`always` 模式要求有任何访问；同一 `(sessionId, turn)` 只触发一次（模块级 Map）；`openTab(PACKAGE, { params: { turn } })`；失败静默（不打断用户）。
- 首次 attach 时只记录基线，不自动打开历史回合。

### 8.5 turnTail 芯片

`conversation.chat.turnTail` 注册一行：`本轮 3 改 2 读 · 查看`，点击 `openTab`；数据来自 `/turns` 缓存（无缓存时懒加载一次）。仅在有活动时渲染，否则返回 `null`。

### 8.5.1 文件与 diff 标签

- 注册第二个 `sidebarRightTabs` 类型（kind `file-control-file`）及对应 `sidebar.right.pane.tab` body。
- 双击带 diff 的文件行：`ctx.sidebarRight.openTab('file-control-file', { params: { turn, index } })`。
- FilePanel 并行请求 `/api/file-control.file`（整文件当前内容）与 `/api/file-control.diff`；`buildMergedRows` 生成完整文件语义，`inlineMergedRows` 展平成单栏：未改动行、删除行、增加行按位置内联，直接渲染在侧栏滚动区背景上（无代码框、无左侧栏），长行 `pre-wrap` 铺满宽度；整文件受 `ui.maxFileBytes`、行数受 `ui.maxFileLines` 限制。
- 面板主体通过注册 `inject` 获得 `openFileTab`，不依赖模块级全局。

### 8.6 设置页

- `settings.section` 注册：`{ name:'settings.section', id: PACKAGE, order: 60, locale: NS, label: () => t('settings.title') }`，并注册 `settings.section.icon`。
- rc.5 插件行配置：`plugins.row.config` 注册 `{ key: '@local/dsh-file-control-engine#file-control-engine', locale: NS }`，`view:'summary'` 返回一行描述，`view:'page'` 渲染同一份表单；由 `config-ledger` 识别后，插件行出现「配置」。
- 数据：GET `/config`；表单：规则表格（路径、备注、删除）、添加行（文本输入 + 「选择目录」`ctx.uiWorkspace.pickDirectory()`）、`autoOpen`、`shellMode`、`protection.mode`、`review.revertEnabled`、上限。
- 保存：POST `/config`；显示成功/失败原因；保存中禁用按钮。
- 校验：绝对路径、去重、最多 100 条、空路径拒绝；错误定位到字段。

### 8.7 样式与可访问性

- 颜色：`var(--dsw-alias-*)`；新增/删除行底色用 `color-mix(in srgb, var(--dsw-alias-state-success-primary|error-primary) 12%, transparent)`；文字/边框用 label/border token。
- diff：`<style>` 元素，类名前缀 `fce-`；等宽字体栈 `ui-monospace, SFMono-Regular, Consolas, monospace`；`white-space: pre; overflow-x: auto`。
- 交互：按钮 `aria-label`，文件行 `aria-expanded`，设置表单 `label`，撤销对话框焦点管理与 Escape 关闭。
- 组件不 `require` 任何 Harness client 包，只用 `react`。

---

## 9. 里程碑与任务分解

### M0 文档（先于代码）

- [ ] REQUIREMENTS / PLAN / PROGRESS / README 落盘
- [ ] 命名、包信息、同类插件结论写入文档

**DoD**：文档可独立指导实现；PROGRESS 全量未勾选。

### M1 工程骨架与安装

- 修复工作区 ACL（一次审批）
- `package.json`、`cordis.patch.yml`、`index.js`、`client.js`（占位 body + locale）、`locale/{en,zh}.json`、`icon.svg`
- `node --check`；`plugin_manager.install_bundle`；`cordis_inspect_query` 确认行；刷新页面确认页签可开

**DoD**：`application: applied`；页签出现且可打开；无 console 崩溃；展示元数据正确。

### M2 账本 + 面板 + 自动打开

- `util/classify/ledger/merge/routes` 与单测
- PanelBody、DiffView、FileList、turnTail 芯片、自动打开控制器
- 端到端：修改回合自动打开、清单与 diff 正确、切轮/重开正确、降级态

**DoD**：FR-1/FR-2 验收标准通过（含非 git 降级）。

### M3 守卫 + 规则管理

- `rules/guard/prompt/command/save/routes(config)` 与单测
- 设置页、`/sentinel`
- 逐工具验证（read/grep/pwsh/write/子代理/符号链接），临时规则后清除

**DoD**：FR-3/FR-5 验收标准通过；面板出现拦截审计。

### M4 轮末保留/撤销

- `capture`、`review/preview|keep|revert` 路由、ReviewBar/ConfirmDialog
- 验证成功、冲突、不可撤销、旧回合、受保护路径拒绝

**DoD**：FR-4 验收标准通过。

### M5 打磨与验收

- i18n/暗色/窄栏/空态/错误态；`node --test`；安装联调；UX 评审子代理；视觉取证（可用时）
- 更新 PROGRESS 勾选与证据；输出验证报告

**DoD**：验收清单全绿或有明确未验证说明；PROGRESS 与最终回复一致。

---

## 10. 测试策略

### 10.1 单元测试（逐文件执行；Windows 沙箱禁止 `node --test` 的子进程管道，见 §10.2）

纯函数测试与外层装配测试都不依赖真实 DSH 运行时：

| 文件 | 覆盖 |
|---|---|
| `rules.test.js` | 路径归一化、前缀边界、大小写、`..`、`~`、目录匹配、空规则 |
| `classify.test.js` | 各工具参数样例 → 分类；apply_patch 多路径；JSON 损坏；MCP 路径扫描 |
| `merge.test.js` | summary + 足迹合并、去重、Windows 路径、截断、降级、捕获标记 |
| `revert.test.js` | 冲突判定、before=null、超限跳过、部分失败 |
| `config.test.js` | 枚举/范围校验、规则去重、绝对路径 |
| `guard.test.js` | 同步匹配、文案、shell 扫描、符号链接权威校验、前像捕获触发 |
| `routes.test.js` | 7 条路由、错误码、配置保存、review 响应脱敏 |
| `host-smoke.test.js` | `apply` 装配 + 假事件折叠 → `/turn` → 捕获 → `/preview` → `/revert` 全链路 |
| `client-smoke.test.js` | 浏览器模块工厂、locale、页签/芯片/设置页注册与自动打开控制器装配 |

当前结果：16 个文件、76 项全部通过。

### 10.2 安装/联调

`install_bundle` → `application: applied`；`cordis_inspect_query`（Config 行/状态）；刷新页面检查页签注册与无 `slot entry crashed`；检查插件管理页标题/描述/图标。

Windows 沙箱下 `node --test test` 会因测试运行器的子进程管道触发 `spawn EPERM`；改为 `node test/<file>.test.js` 逐文件执行（`node:test` 在进程内运行）。

### 10.3 功能验证

| 功能 | 方法 |
|---|---|
| FR-1/2 | 真实编辑回合：观察自动打开；核对清单与 diff；切轮、重开、非 git 降级 |
| FR-3 | 临时规则 `.sentinel-test`：read/grep/glob/pwsh Get-Content/write/子代理/符号链接；核对文案；清除规则 |
| FR-4 | 制造一轮 write+edit+shell 改动：preview → revert → 校验；轮后手改制造冲突；旧回合检查 |
| FR-5 | 设置页增删规则、保存失败场景；`/sentinel list|block|unblock` |
| FR-6 | 中英、亮暗、390 px |

### 10.4 视觉与 UX

优先已连接的 Web 页面；可用 `moli_fetch` 截图取证。按 `dsh-doc` 要求执行一次 UI/UX 子代理评审并修复实质问题。无法获得浏览器控制时，如实报告「渲染未验证」，不伪造截图。

---

## 11. 安装、迭代与回滚

- **安装**：`plugin_manager.install_bundle`，target 为绝对包目录 `E:\Users\dsh\dsh_plugin_file_mgr`；需要审批。
- **Host 迭代**：链接目录安装；修改后通过 `set_plugin(enabled:false→true)` 重载；必要时重启应用（启动时加载）。
- **Client 迭代**：刷新页面重新加载 `client.js`（无构建）。
- **回滚**：`set_plugin(false)` 或 `remove_bundle`；确认守卫、路由、页签消失，规则不再生效。
- **数据**：无持久数据；卸载即清理。

---

## 12. 风险、限制与假设

1. **非安全边界**：shell 文本扫描可被变量拼接/编码绕过；`skill`、`session_search`、`job_output`、Host 内部读取无法按路径拦截；`shellMode:'deny'` 才提供强保证。
2. **与 shield 重叠**：守卫为精简版；README 给出分工建议，配置可关闭。
3. **撤销范围**：仅最新已结束回合、文件工具介导、UTF-8 文本、≤512 KiB/文件、≤50 文件；shell/其它插件不可撤销；轮后修改冲突拒绝。
4. **进程内数据**：diff 依赖 `workspaceChanges` 内存；插件重载后账本可回放但 diff 不保证；非 git 降级。
5. **自动打开**：仅屏上会话触发；刷新期间结束的回合不触发；binding 未就绪时该轮跳过（turnTail 芯片兜底）。
6. **配置热更新**：依赖 schemastery volatile；不支持时保存后重载，捕获数据释放、diff 可能丢失，面板提示。
7. **版本耦合**：升级 DSH 需复核页签调度键、`connection.fetch`、`tools.guard`、`workspaceChanges`、事件字段；解码做形状校验并降级。
8. **全局 profile 影响**：安装需要 ACL 修复与安装两次审批；拒绝则交付目录与手动安装说明。
9. **假设待验证**：
   - `eventSource` 对屏上会话可用且 append 可见；
   - `Config` volatile 可用；
   - `snapshotEvents` 回放可用；
   - `fetch('api/…')` 同源可用；
   - 链接目录安装后 Host 改动可通过关/开重载、客户端改动刷新页面生效。

---

## 13. 与同类插件的共存

| 场景 | 建议 |
|---|---|
| 已装 dsh-file-shield | 可保留其更强屏蔽；本插件把 `protection.mode` 设为 `off`，只使用面板与读取追踪；或保留本插件守卫作双保险（两个守卫都是 deny，互不冲突） |
| 已装 dsh-diff-review | 写前审批归它；本插件只做轮末视图与撤销，避免重复提示 |
| 已装 dsh-audit-rollback | 需要持久审计/CLI 回滚时用它；本插件撤销只覆盖最近回合 |
| 同时安装 | 不修改其配置、不读取其状态文件、不依赖其内部路由；只共存 |

---

## 14. 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| 0.1 | 2026-11-20 | 初稿（File Sentinel） |
| 1.0 | 2026-11-20 | 更名文件管控引擎；纳入同类排查与取舍；审批改为轮末保留/撤销；补充契约、路由、捕获设计、里程碑 |
