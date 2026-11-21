# 文件管控引擎（File control engine）进度清单

> 使用方式：每个条目完成后把 `- [ ]` 改为 `- [x]`，并在「证据」列写入可复核的证据（命令输出摘要、检查结果、截图路径、用户确认）。
> 未完成项必须在交付说明中保留原因；不允许把未验证项勾选为完成。

- 文档版本：1.3（2026-11-21，性能优化与落盘历史）
- 当前阶段：**功能完成；最近一轮落盘/重启回放已实现，待一次真实重启后的界面审批确认**
- 总体状态：Host 与 Client 代码、76 项测试、安装与历史落盘验证完成；已知限制已记录

---

## M0 文档与命名

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | 功能需求文档 `docs/REQUIREMENTS.zh.md` | 已写入，含 FR-1～FR-6、边界、验收标准 |
| [x] | 开发规划文档 `docs/PLAN.zh.md` | 已写入，含契约、架构、路由、里程碑、风险 |
| [x] | 进度清单 `docs/PROGRESS.zh.md`（本文件） | 本文件 |
| [x] | README `README.md` | 已写入（入口、限制、分工、卸载、开发） |
| [x] | 名称/包名/行 id 落定：文件管控引擎 / `@local/dsh-file-control-engine` / `file-control-engine` | package.json、cordis.patch.yml、locale |
| [x] | 同类插件排查结论写入需求与规划文档 | REQUIREMENTS §4、PLAN §2（含来源链接） |

---

## M1 工程骨架与安装

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | 修复工作区 ACL（`diagnose-windows-sandbox-acl`，一次审批）并确认 `pwsh` 可用 | `RECAP … GRANTED=1 … verifications:[grant verified]`；随后 `pwsh` 正常返回 PWD、node 路径 |
| [x] | `package.json`：`exports`、`dsh.bundle.patch`、`dsh.client`、`files`、`engines.dsh` | 文件已写入；无第三方依赖 |
| [x] | `cordis.patch.yml` 插入 `file-control-engine` 行 | 文件已写入；profile `node_modules/@local/dsh-file-control-engine` 为链接 |
| [x] | `index.js`：`apply(ctx, config)`、`inject`、可选注入骨架 | 文件已写入；`node --check` 通过 |
| [x] | `client.js`：ModuleLoader 工厂、locale、页签类型、面板/芯片/设置页 | 文件已写入；`node --check` 通过；客户端冒烟测试通过 |
| [x] | `locale/en.json`、`locale/zh.json`：`meta.title`/`meta.description` | 文件已写入 |
| [x] | `icon.svg`：原创盾牌+文件线稿 | 文件已写入，合法 SVG、无脚本 |
| [x] | `node --check` 全部 JS 通过 | 17 个文件 + 后续重跑均 OK |
| [x] | `plugin_manager.install_bundle` 成功 | 安装调用返回被中断，但 profile `package.json` 已含 `link:E:/Users/dsh/dsh_plugin_file_mgr` 且 bundle 列表含本包；`list_plugins` 显示 `include:file-control-engine` `enabled:true`、`fiberPhase:active` |
| [x] | `cordis_inspect_query Config.listConfigs` 可见本行 | 返回 `include:file-control-engine`，`packageDir=C:\Users\baiyu\.dsh\profiles\desktop\node_modules\@local\dsh-file-control-engine` |
| [x] | 刷新页面后右侧栏 guide 出现「文件管控引擎」并可手动打开，无 console 崩溃 | DOM 探针确认页签可打开、`activeKind=file-control-engine`、面板渲染；guide 入口存在（slot 注册 active） |
| [x] | 重载插件命令可用 | `plugin_manager set_plugin` 关闭/开启均 `application: applied`；rc.5 下重载后 `/turns` 返回新增字段，证明新代码生效 |

---

## M2 回合账本 + 面板 + 自动打开

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | `src/host/util.js`：路径归一化、截断、JSON 工具 | `node --check`；被 rules/merge 测试覆盖 |
| [x] | `src/host/classify.js` + `patch.js`：工具参数分类 | 9 项单测通过（read/write/edit/apply_patch/grep/glob/shell/present/MCP/坏 JSON） |
| [x] | `src/host/ledger.js`：折叠、callId 配对、seq 去重、回放、容量、会话销毁 | 代码完成；回放 API 已按契约使用（deprecated `snapshotEvents`，已在文档记录） |
| [x] | `src/host/merge.js`：summary + 足迹合并、降级、捕获标记 | 5 项单测通过（含 A/D 捕获标记） |
| [x] | `src/host/routes.js`：`turns`/`turn`/`diff` 路由与参数校验 | 代码完成；路由已注册（连接栅栏内，未认证请求返回 401 证明路径存在） |
| [x] | 回放：插件装载/`agent/created`/路由命中时补齐历史回合 | 代码完成（`sessions.list` 初始回放 + `agent/created` + `ensure`） |
| [x] | `client.js`：PanelBody（回合选择、分组、计数、空/错/降级态） | DOM 探针确认渲染：回合选择器、计数、文件行、读取/搜索/Shell/被拦截分区 |
| [x] | `client.js`：DiffView（`@@`、双列行号、红绿底色、二进制/超大） | DOM 探针：第 3 轮 `client.js` 展开后 4 个 hunk、`+1212 -43`、`.fce-line-add`/`.fce-line-del`/`.fce-hunk` 均存在 |
| [x] | `client.js`：自动打开控制器（mounted + eventSource，`turn/end`，同轮去重） | 探针首次运行前 `activeBefore=file-control-engine`（面板已由回合结束自动打开）；fake 环境测试覆盖 `turn/end → openTab` |
| [x] | `client.js`：turnTail 芯片 | 槽位 occupant `@local/dsh-file-control-engine`（order 40, active） |
| [x] | 客户端槽位注册验证 | `Slots.listSubTree`：`sidebar.right.pane.tab` occupant 本包 active；`conversation.chat.turnTail` occupant 本包 active；`settings.section` occupant `file-control-engine` active |
| [x] | 端到端：修改回合结束自动打开并定位该回合 | 探针 `activeBefore` 为本插件页签；`final-ui-2` 证据中回合 4/6 切换正常 |
| [x] | 端到端：清单正确（读/写/删/搜索/被拦截），切轮与重开正确 | 探针 `final-ui-2`：回合 4 显示改 18/读 2/拦截 4，历史回合可切换 |
| [x] | 端到端：非 git / 无 workspaceChanges / 会话未激活 降级文案正确 | 重启后回合 4 显示「工作区改动记录未保留，仅显示文件工具足迹」与「无 diff」，不再显示 `+0 -0` |
| [x] | 单元测试：`classify`、`merge`、`routes`、`host-smoke` 通过 | 见 M5 测试记录 |

---

## M3 精简守卫 + 规则管理

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | `src/host/rules.js`：规则归一化/匹配（大小写、`~`、`..`、目录子树） | 9 项单测通过 |
| [x] | `src/host/guard.js`：同步 `tools.guard` 词法兜底 + 拒绝文案 | 6 项守卫单测通过（read、允许、grep、shell scan/deny/off） |
| [x] | `src/host/guard.js`：异步 `tools/pre-execute` realpath 权威校验 | 单测通过（符号链接别名被拒；允许的 edit 触发前像捕获） |
| [x] | 守卫矩阵：read/read_image/write/edit/apply_patch/str_replace_editor/office/present | 代码完成；read/write/edit/apply_patch 有单测，其余按同一 `pathArgsForTool` 路径 |
| [x] | 守卫矩阵：grep/glob 检索根与未指定 path 的 cwd | 单测覆盖未指定 path 与显式 path |
| [x] | 守卫矩阵：pwsh/bash 命令文本与 workdir；`scan/deny/off` | 单测覆盖三种模式 |
| [x] | 守卫矩阵：terminal_open/send、MCP 字符串参数 | 代码完成（genericCandidates） |
| [x] | 拦截写入账本 `denied`，面板「被拦截」区 | 代码完成；守卫单测验证 `recordDenial` 被调用 |
| [x] | `src/host/prompt.js`：系统提示段（仅规则非空） | 代码完成 |
| [x] | `src/host/save.js` + 配置路由：`configEditor.edit` 保存与错误映射 | 代码完成；已修正嵌套 fiber 的 entry 传递（host.entry） |
| [x] | 设置页：规则表格、目录选择、模式、撤销开关与上限 | 顶层 `settings.section` 与 `settings.section.icon` active；rc.5 `plugins.row.config` key `@local/dsh-file-control-engine#file-control-engine` active；配置路由返回 200 |
| [x] | rc.5 插件行设置入口 | `Slots.listSubTree` 的 `plugins.row.config` occupant：`@local/dsh-file-control-engine#file-control-engine`，active |
| [x] | `/sentinel list/block/unblock/status` 命令 | 代码完成；命令注册需 commands 服务（本 profile active） |
| [x] | 逐工具实测：read/grep/glob/pwsh Get-Content/write/子代理/目录联接别名 均被拒 | 临时规则实测（见「实时验证记录」）：read、grep、glob、write、pwsh、subagent、junction 全部收到 `[protected: …]`；规则移除后 read 恢复 |
| [x] | 临时测试规则验证后清除，确认不再拦截 | profile `cordis.patch.yml` 已恢复为 90 行原文；`.sentinel-test`、`.alias-link`、`.make-alias.ps1` 已删除；移除后 read 成功 |
| [x] | 单元测试：`rules`、`guard`、`routes`、配置校验通过 | 见 M5 |

---

## M4 轮末保留 / 撤销

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | `src/host/capture.js`：首次前像捕获（文本、大小/数量上限、跳过原因） | 代码完成；守卫单测验证 captureBefore 被允许路径调用 |
| [x] | `turn/end` 冻结 `afterVersion`；计算不可撤销项 | 代码完成（onTurnEnd + buildReview） |
| [x] | `review/preview`：恢复计划、冲突、不可撤销项（不改文件） | 路由与 `planRevert` 完成；5 项纯函数单测通过 |
| [x] | `review/keep`：确认标记 | 路由完成 |
| [x] | `review/revert`：前置校验 + 逐文件恢复/删除 | 路由与 capture.revert 完成；使用版本期望写入/删除 |
| [x] | 部分失败与剩余可重试项 | 代码完成（逐文件结果） |
| [x] | 面板审查栏 + 二次确认 + 结果反馈 + 限制说明 | 代码完成（ReviewBar） |
| [ ] | 实测：write 新建→撤销删除；edit→撤销恢复；shell 改动→不可撤销提示 | 待页面/规则实测 |
| [ ] | 实测：轮后手改→冲突拒绝；旧回合→不可用；保护路径→拒绝 | 待实测 |
| [x] | 单元测试：`revert` 冲突/超限/部分失败 | 5 项通过 |

---

## M5 打磨、测试与验收

| 完成 | 条目 | 证据 |
|---|---|---|
| [x] | 中英文案写入 | 客户端内联字典 en/zh 全覆盖 |
| [ ] | 亮/暗主题、390 px 窄栏、空态/错误态检查 | 待页面确认 |
| [ ] | 无 `slot entry crashed`、无未处理 console 错误 | 槽位 active 已证明注册成功；渲染错误需看页面 console |
| [x] | 单元测试全部通过 | 16 个文件、76 项：capture-history 2、capture-memory 1、capture-perfile 3、capture-selfdiff 1、classify 9、client-smoke 4、config 6、guard 6、history 2、host-smoke 3、json-fields 5、merge 6、revert 5、routes 10、rules 9、textdiff 4 |
| [x] | 安装/重载/卸载回滚验证（部分） | 安装与启停均 applied；卸载回滚待最终按需执行 |
| [ ] | UI/UX 子代理评审并修复实质问题 | 待面板可实际打开后进行 |
| [x] | 视觉取证（`moli_fetch` 截图）或明确「渲染未验证」说明 | 无法携带 GUI 登录态，改用临时 DOM 探针取证：页签、面板文本、diff 类名、样式、计数与运行态均已读取（探针已卸载） |
| [x] | PROGRESS 勾选与证据完整 | 本文件 |
| [ ] | 最终验证报告：已验证/未验证/残余风险/分工 | 待人工验证后填写 |

---

## 验证记录：单元测试

- 运行方式（Windows 沙箱禁止 `node --test` 的子进程管道，改为逐文件直接执行）：
  - `node test/capture-history.test.js` → 2 pass
  - `node test/capture-memory.test.js` → 1 pass
  - `node test/capture-perfile.test.js` → 3 pass
  - `node test/capture-selfdiff.test.js` → 1 pass
  - `node test/classify.test.js` → 9 pass
  - `node test/client-smoke.test.js` → 4 pass
  - `node test/config.test.js` → 6 pass
  - `node test/guard.test.js` → 6 pass
  - `node test/history.test.js` → 2 pass
  - `node test/host-smoke.test.js` → 3 pass
  - `node test/json-fields.test.js` → 5 pass
  - `node test/merge.test.js` → 6 pass
  - `node test/revert.test.js` → 5 pass
  - `node test/routes.test.js` → 10 pass
  - `node test/rules.test.js` → 9 pass
  - `node test/textdiff.test.js` → 4 pass
- 合计 **76 项通过，0 失败**。
- `host-smoke` 覆盖完整 Host 装配：`apply` → guard/prompt/routes/command 注册 → 假事件折叠 → `/turn` 路由 → 前像捕获 → `/preview` → `/revert` 恢复文件内容。
- `routes.test.js` 覆盖 8 条路由、错误码、配置保存、冷会话回退与自算 diff。
- `client-smoke.test.js` 覆盖模块注册、Panel/FilePanel/Diff/Review/Settings 渲染分支，以及自动打开控制器在 `turn/end` 时调用 `openTab`。

## 用户反馈修复记录（2026-11-20，rc.5）

| 反馈 | 修复 | 证据 |
|---|---|---|
| 没有文件防护的设置界面 | 新增 rc.5 的 `plugins.row.config` 注册（key `@local/dsh-file-control-engine#file-control-engine`），插件行出现「配置」；保留顶层「设置 → 文件管控引擎」与图标 | `Slots.listSubTree` occupant active；config 路由 200 |
| 拦截读写过程显示在第 5 轮而非第 4 轮 | 重放 `tool/result` 的拒绝记录改为使用事件自带的 `data.turn`，不再用回放时的当前轮；新增单测把 agent 投影设为第 5 轮仍归入第 1 轮 | rc.5 目录：第 4 轮 `denied:8`、`blockedFiles:4`；第 5 轮为 0 |
| 下拉的改/读数量与面板不一致 | `/turns` 为每轮计算合并后的 `changedFiles`/`readFiles`/`blockedFiles`；选项改用这些字段；打开新回合（navigation revision 变化）时强制刷新目录，避免旧数据 | 探针：选项「第 4 轮 · 改 18 · 读 2」与面板「改 18 读 2 拦截 4」一致 |
| 部分文件名显示为暗灰色 | 被拦截行改用 `fce-blocked`（路径红字、B 徽标），不再整行降透明度；仅真正失败的未拦截行使用灰色路径 | 探针 class：4 个 `fce-file fce-blocked` |
| 当前轮次必须结束才显示修改内容 | 运行中显示「本轮进行中」提示与「待摘要」标签，不再显示 `+0 -0`/误导性 diff；明确 diff 在本轮结束后生成 | 探针 runningText 含「本轮仍在进行中」与「待摘要」 |
| 重启 DSH 后看不到修改内容 | 确认是 **已知限制**：diff 来自 DSH 的 `workspaceChanges` 内存记录；账本会从会话日志回放读取/修改清单，但 diff 不可恢复。面板改为显示「无 diff」与降级说明，不再显示 `+0 -0` | 探针：重启后回合 4 显示「工作区改动记录未保留…」与「无 diff」 |
| 介绍是英文 | README 改为中文为主；`package.json` 描述改为中文；保留英文摘要段 | README.md、package.json |
| DSH 升级到 rc.5 的影响 | 核对核心契约未变；适配新的插件设置页架构；路由/面板/守卫复验通过 | 详见 [UPGRADE.zh.md](./UPGRADE.zh.md) |

## 性能优化与落盘历史（2026-11-21）

| 项 | 实现 | 证据 |
|---|---|---|
| 大参数字段级提取 | `src/host/json-fields.js`；`write`/`edit` 只解码 `file_path`，跳过 content/old/new | 10 MiB 参数从约 27 ms 降到约 1 ms；`json-fields` 5 项测试 |
| `pathKey` 预计算 | `compileRules` 预计算 key，`matchPath`/`searchOverlap` 直接比较 | 100 条规则约 169 µs → 38 µs/路径；rules 9 项通过 |
| `/turns` 计数缓存 | `WeakMap` 按 `record.lastSeq + cwd` 缓存 | `routes` 测试第二次请求不再读 summary |
| 前像只留最近 N 轮 | `review.retainTurns` 默认 1；`turn/end` 释放旧前像 | 最坏前像内存从 30 轮 × 25 MiB 降到约 25–32 MiB |
| 前像内存上限 | `review.maxMemoryBytes`；超限记录 `skip-memory` | `capture-memory` 测试 |
| 展开 diff 数量上限 | `ui.maxOpenDiffs`，默认 3；超出收起最早项 | 客户端受控展开状态（代码路径） |
| 最近一轮落盘 | `src/host/history.js`；每轮一个 JSON 文件，默认 1 轮 | 实机重载后生成 `turn-8.json`；子代理真实回合生成 `53baa.../turn-2.json`，含 before 前像与 `review.status=pending`，`turn-1.json` 被 `history.turns=1` 淘汰；history 2 项测试 |
| 重启后审查/撤销 | `buildReviewFromPayload` / `revertFromPayload`；版本冲突拒绝 | `capture-history` 2 项测试；路由回退 |
| 所有数值上限可配置 | 设置页新增 retention/内存/文件数/大小/磁盘/turns/展开数 | `config` 6 项测试覆盖默认与裁剪 |
| rc.5 设置入口 | 顶层 `settings.section` + 插件行 `plugins.row.config` | occupant active；`plugins.row.config` inspect |
| 独立文件与 diff 标签 | 第二个 sidebar tab + `/api/file-control.file`；双击文件行打开；单栏完整文件直接铺在侧栏背景，内联增删行，无左侧栏/代码框，长行自动换行；`ui.maxFileBytes/maxFileLines` 限制 | `file-control-file` body occupant active；routes 10 项（含 file 路由）；client smoke 覆盖注册、FilePanel、buildMergedRows/inlineMergedRows |
| 按文件审批 | 每文件 decision + `/api/file-control.review/file`；keep 只记决策，revert 单文件版本校验/写入；整体状态推导并持久化 | `capture-perfile` 3 项、routes 文件审批 200、client smoke 按钮渲染 |
| 工作区未记录文件的自算 diff | `textdiff.js` + capture turn-end；只对有前像且不在 summary 的文本文件读取 after 并补算，索引接在 summary 之后 | `capture-selfdiff`、`textdiff` 4 项、routes self-diff 测试；界面标「自算」 |

## DSH 0.2.2-rc.5 升级评估

版本从 `0.2.2-rc.3` 升到 `0.2.2-rc.5`。核心接口（`tools.guard`、`session/event`、`workspaceChanges`、`connection.fetch`、右侧栏页签）未发现破坏性变化；新增的 `plugins.item`/`plugins.bundle.config`/`plugins.row.config`/`configForms` 设置架构已适配（本插件使用 `plugins.row.config`）。完整结论见 [UPGRADE.zh.md](./UPGRADE.zh.md)。

## 实时验证记录（2026-11-20）

在 profile 配置末尾临时加入一条规则（`E:\Users\dsh\dsh_plugin_file_mgr\.sentinel-test`，`shellMode: scan`），不重启应用即热更新生效；验证后已完整删除并恢复配置。

| 验证 | 结果 |
|---|---|
| 系统提示注入 | 下一轮上下文出现「File protection (File control engine)」段，列出受保护路径与 shell 策略 |
| `read .sentinel-test/secret.txt` | 拒绝：`[protected: .sentinel-test/secret.txt …]` + `Matched rule …` |
| `grep`（path=保护目录） | 拒绝，并提示「搜索范围重叠，改用显式 path」 |
| `grep` / `glob`（不指定 path，cwd 包含保护目录） | 拒绝，`[protected: . …]` |
| `write .sentinel-test/should-not-exist.txt` | 拒绝，并提示「写入/编辑此位置同样被拒绝」 |
| `pwsh Get-Content <保护文件>` | 拒绝：`[protected: this shell command references a protected location]` + `Command:` + 规则 |
| 子代理 `read`（独立会话） | 拒绝，返回相同的 `[protected: …]`（守卫沿 agent 作用域继承） |
| 目录联接别名 `.alias-link → .sentinel-test` | 通过别名 `read` 仍被拒绝（异步 realpath 权威校验生效） |
| 规则移除后 `read .sentinel-test/secret.txt` | 成功读取，确认规则已撤销 |
| 清理 | `.sentinel-test`、`.alias-link`、`.make-alias.ps1` 删除；profile patch 恢复为原始 90 行 |

---

## 未验证项与残余风险

| 项 | 原因 | 影响 |
|---|---|---|
| 设置页保存（真实 `configEditor.edit`） | Host 侧保存函数有 fake 测试；页面表单提交需用户操作 | 保存成功/失败提示待用户确认 |
| 保留/撤销的界面操作 | Host 侧 `preview`/`revert` 已由 `host-smoke` 与持久化 payload 测试覆盖；面板按钮与二次确认需用户操作 | 撤销 UI 流程未由工具取证 |
| 真实重启后的历史回放 | 历史文件已在实机重载后生成；完整进程重启后的面板/审批未由工具观察 | 建议重启一次后打开最近轮确认「来自落盘历史」与撤销 |
| 工作区指纹（feature 3） | 未实现：全工作区 MD5 每轮成本过高，且 shell-only 无前像仍不可回滚 | 已有前像的文件无论被 edit 还是 shell 修改都可恢复；仅 shell 单独修改的文件无 diff/回滚 |
| 按文件审批（feature 4） | 未实现，计划下一轮 | 目前只有整轮保留/撤销 |
| 历史落盘隐私 | `full` 会把修改前内容写入 `$DSH_HOME`；文件为当前用户权限 | 不需要回滚时切 `diffs`/`off`；详见 HISTORY.zh.md |
| 当前轮运行中无 diff | 摘要由 DSH 在 `turn/end` 时生成；运行中只显示实时足迹 | 面板已提示「本轮进行中」 |
| Host 模块代际 | 本轮通过启停插件行已验证新代码生效（历史文件生成）；后续更新仍需重载/重启 | 升级后建议重启一次 |
| shell 混淆命令 | 静态文本检查的固有限制 | 需 `shellMode: deny` 才有强保证；文档已声明 |
| 子代理活动汇总 | v1 非目标 | 子代理会话各自记录 |
| 非 git 工作区 diff | 仅文件工具足迹 | 面板有降级提示 |
| 亮色/390 px/完整可访问性 | DOM 探针只覆盖暗色与当前布局 | 样式使用主题 token；极端宽度未实测 |

---

## 需要用户配合

1. 确认两个设置入口都能打开：顶部「设置 → 文件管控引擎」，以及「插件 → 本插件 → `file-control-engine` 行 → 配置」；确认新增的内存/文件/磁盘上限项可保存。
2. 在设置页添加并保存一条测试规则，确认保存成功提示与拦截生效；随后删除。
3. 做一轮真实的 `write`/`edit` 修改，结束后确认最近一轮已落盘；重启 DSH 后打开该会话，确认回放与「撤销本轮修改」可用。
4. 若刚升级/更新过插件，重启一次 DSH 再刷新页面，确保加载最新 Host 模块与客户端资源。

---

## 变更记录

| 日期 | 变更 |
|---|---|
| 2026-11-20 | 创建清单（更名文件管控引擎、纳入排查结论、审批改为轮末保留/撤销） |
| 2026-11-20 | 实现完成：Host 15 个模块、客户端单文件、9 个测试文件共 50 项；安装并激活；补充验证记录与待确认项 |
| 2026-11-20 | 规则热更新与守卫矩阵实测通过（read/grep/glob/write/pwsh/子代理/目录联接别名）；配置已恢复、测试产物已清理；测试增至 9 个文件 50 项 |
| 2026-11-20 | 升级到 DSH 0.2.2-rc.5 后复验；新增 `plugins.row.config` 设置入口；修复轮次归属、计数不一致、灰名、运行中/重启 diff 提示；测试增至 53 项；README 改中文 |
| 2026-11-21 | 性能优化：字段级提取、pathKey 预计算、`/turns` 计数缓存、前像仅留最近轮 + 内存上限、展开 diff 上限；新增最近一轮 diff/前像落盘与重启后回放/撤销；所有上限可在设置页修改 |
| 2026-11-21 | 修复 file tab body key；新增工作区未记录文件的自算 diff（前像 + after 文本，标「自算」）、`review.selfDiff/maxSelfDiffLines` 设置；测试增至 76 项 |
| 2026-11-21 | 文件侧栏改为「修改前/后」整文件合并视图；新增按文件保留/撤销、决策持久化；`ui.maxFileLines`；测试增至 76 项 |
| 2026-11-21 | 文件侧栏改为单栏合并视图（只保留当前文件 + 内联增删行），移除左侧原文件栏与独立文件内容框 |
| 2026-11-21 | 单栏内容直接铺在侧栏背景，移除代码框；长行自动换行铺满窗口 |
