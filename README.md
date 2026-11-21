# 文件管控引擎（File control engine）

DSH（DeepSeek Harness）插件：按**回合**展示 Agent 读取、修改、新增、删除、搜索过的文件，用 Git 风格 diff 呈现改动，并在本轮有文件改动结束时自动打开右侧栏。附带受保护路径的精简守卫、拦截审计，以及轮末「保留 / 撤销」审查。

已在 DSH `0.2.2-rc.5`（Windows / Web GUI）测试；`0.2.2-rc.3` 起的同版本系列可用。

## 入口

- **右侧栏「本轮文件」页签**：回合文件面板；有文件改动的回合结束后自动打开。
- **右侧栏 guide**：手动打开面板。
- **设置 →「文件管控引擎」**：受保护路径、自动打开、shell 策略、撤销上限。
- **插件 → 本插件 → `file-control-engine` 行 → 配置**（DSH 0.2.2-rc.5 的插件页）：同一份设置表单。
- **`/sentinel`**（仅用户可输入）：`list`、`block <绝对路径>`、`unblock <绝对路径>`、`status`。

## 面板内容

- **改动文件**：修改 `M` / 新增 `A` / 删除 `D` / 被拦截 `B`，带 `+N/-N`；点击展开 unified diff（`@@` 头、旧/新行号、新增绿底、删除红底）。**双击有 diff 的文件行**，在独立侧栏标签「文件与 diff」中打开**单栏合并视图**：完整当前文件直接铺在侧栏背景上，新增行 `+` 绿色、删除行 `-` 红色内联插入；没有左侧原文件栏、没有代码框，长行自动换行铺满窗口宽度。
- **按文件审批**：每个改动文件行提供「保留此文件 / 撤销此文件」；只处理该文件，冲突也只拒绝该文件。整轮「保留修改 / 撤销本轮修改」仍保留，作用于仍待决定的文件。
- **自算 diff**：如果某个文件被文件工具修改、但工作区 summary 没有记录（净零、被忽略、非 git 等），插件会用捕获的前像与回合结束时的内容自行补算 diff，并标记「自算」。这只处理有前像的文件；shell/MCP 单独修改且无前像的文件仍无法生成 diff。
- **读取文件**：`read` / `read_image` / `str_replace_editor view` 的目标。
- **搜索**：`grep` / `glob` 的模式与范围。
- **Shell**：本轮的 shell 命令（截断），并提示无法逐文件追踪。
- **被拦截**：每条守卫拒绝记录（工具、路径、命中规则）。

回合账本保存在 Host 进程内（默认每会话最近 30 轮）；**最近一轮**的完整面板数据、diff 与前像（`full` 模式）会落盘到 `$DSH_HOME/state/file-control-engine/history/<session>/turn-<n>.json`。重启 DSH 后仍可回放最近一轮并审批撤销；更早的回合按 `history.turns` 保留（默认 1）。

## 受保护路径

规则是绝对文件或目录路径；目录保护整棵子树。匹配在 Windows 上不区分大小写，并会解析符号链接/目录联接后再判断。拦截覆盖 `read`、`read_image`、`write`、`edit`、`apply_patch`、`str_replace_editor`、`grep`、`glob`、`office_*`、`present`、`pwsh`/`bash` 的命令文本与 workdir、`terminal_open/send`、MCP 工具的字符串参数。拒绝文案会明确告诉模型：**所有工具与子代理都被拒绝**，不要换工具/换路径重试，需要内容时请用户在设置中解除。

shell 策略：`scan`（默认，命令文本命中保护路径即拒）、`deny`（有规则时拒绝所有 shell）、`off`（不检查）。

**这是工具层的软约束，不是安全边界。** 刻意混淆的 shell（变量拼接、编码命令）、技能加载、会话搜索回放与 Host 内部读取无法按路径拦截；需要强保证时把 shell 策略设为 `deny`。

## 性能与可调上限

所有数值上限都在设置页可改，默认值如下：

| 设置 | 默认 | 作用 |
|---|---|---|
| `retentionTurns` | 30 | Host 内存中保留的回合记录数 |
| `review.maxFiles` / `maxFileBytes` | 50 / 512 KiB | 每轮前像文件数 / 单文件大小 |
| `review.retainTurns` | 1 | 内存中保留前像的回合数（更早的前像释放） |
| `review.maxMemoryBytes` | 32 MiB | 每会话前像内存上限 |
| `review.selfDiff` | `true` | 对工作区未记录、但有前像的文件自行补算 diff |
| `review.maxSelfDiffLines` | 4000 | 自算 diff 的行数上限 |
| `ui.maxOpenDiffs` | 3 | 面板同时展开的 diff 数 |
| `ui.maxFileBytes` | 2 MiB | 独立「文件与 diff」标签的整文件预览上限 |
| `ui.maxFileLines` | 5000 | 单栏合并视图最多渲染的行数 |
| `history.mode` | `full` | `off` / `diffs`（仅显示）/ `full`（含前像，可重启后撤销） |
| `history.turns` | 1 | 磁盘保留的已完成回合数 |
| `history.maxFiles` | 50 | 每轮最多落盘的文件 diff 数 |
| `history.maxFileBytes` | 512 KiB | 落盘前像单文件上限 |
| `history.maxDiffBytes` | 1 MiB | 单个 diff 上限 |
| `history.maxTurnBytes` | 4 MiB | 单轮落盘上限 |
| `history.maxSessionBytes` | 32 MiB | 每会话落盘上限 |

正常使用下开销主要是工具调用时的同步路径匹配（微秒级）、每轮一次的前像读取（首次写入每路径一次）和面板打开时的合并计数；diff 仅在展开时生成。落盘在回合结束后异步生成 diff/序列化，不阻塞 `turn/end`。

## 重启后回放与撤销

- `history.mode: full` 会把最近一轮的 diff、文件清单与**修改前内容**写入 `$DSH_HOME`（仅本机用户目录，用户自定义上限可裁剪）。
- 重启后打开该会话：面板从持久化数据回放；可按文件撤销，或整轮撤销；版本不匹配会以冲突拒绝。
- 仅文件工具介导的 UTF-8 文本修改可撤销；shell/其他插件改动、二进制、超大文件仍只能显示，不能回滚。
- 不需要回滚时建议 `history.mode: diffs`（只存 diff，不落文件内容）或 `off`；`history.turns`、`max*Bytes` 可进一步限制磁盘。

## 轮末保留 / 撤销

最新一个已结束回合的文件行提供「保留此文件 / 撤销此文件」，底部同时保留整轮「保留修改 / 撤销本轮修改」。单文件撤销只做该文件的版本校验与写入/删除；整轮撤销前会预演并二次确认。只覆盖文件工具介导、被插件捕获的 UTF-8 文本修改（默认单文件 ≤ 512 KiB、单轮 ≤ 50 个文件）。

不可撤销并在预演中列出的项：shell/terminal/MCP/其他插件产生的改动、二进制、超大、捕获失败；回合结束后又被修改的文件会以冲突拒绝（单文件操作只拒绝该文件，整轮撤销拒绝整次）；受保护路径不会被撤销。这是审查便利，不是备份系统。

## 与同类插件的分工

| 需要 | 建议 |
|---|---|
| 最强读取/搜索/写入屏蔽、全局/项目/会话规则 | [dsh-file-shield](https://github.com/Yazzyk/dsh-file-shield) |
| 写入**落盘前**逐条接受/拒绝并看 diff | [dsh-diff-review](https://github.com/wyk4447/dsh-diff-review) |
| 持久审计、会话/CLI 回滚 | [dsh-guard / dsh-audit-rollback](https://github.com/KouzakiUmi/dsh-guard) |
| 回合级读取追踪 + 自动打开 + 精简守卫 + 轮末审查 | 本插件 |

可以同时安装。若已用 shield 承担屏蔽，把本插件 `protection.mode` 设为 `off`，只保留面板与读取追踪。

## 安装

本地 bundle，用 DSH 插件管理器的「添加插件」或 `plugin_manager` 的 `install_bundle` 指向本目录绝对路径安装。安装后重启一次 DSH 以加载 Host 模块；浏览器端改动刷新页面即可。

## 卸载

在插件管理中停用或移除本 bundle。插件不写 profile 数据；规则保存在本插件行的配置里。

## 开发与测试

不依赖构建步骤。Host 代码在 `index.js` + `src/host/`，浏览器端为单文件 `client.js`。

```powershell
node --check index.js
node test/<每个>.test.js     # Windows 沙箱下逐文件运行（node --test 的子进程管道会 EPERM）
```

人工验收步骤见 [docs/VERIFY.zh.md](docs/VERIFY.zh.md)，DSH 0.2.2-rc.5 升级评估见 [docs/UPGRADE.zh.md](docs/UPGRADE.zh.md)，落盘历史设计见 [docs/HISTORY.zh.md](docs/HISTORY.zh.md)，性能数据见 [docs/PERFORMANCE.zh.md](docs/PERFORMANCE.zh.md)。

## English summary

A DSH plugin that reviews one agent turn at a time: which files the agent read, modified, added, deleted or searched, with a Git-style diff, opened automatically in the right sidebar when a turn that changed files ends. It also provides a compact protected-path guard with denial audit and a turn-end keep/revert review for tool-mediated text edits. The guard is a soft tool-layer policy, not a security boundary. Workspace diffs are in-memory and unavailable after a restart; the turn activity list is rebuilt from the session log.
