<div align="center">
<img src="icon.svg" width="96" height="96" alt="文件管控引擎图标">

<h1>文件管控引擎</h1>

<p><strong>File Control Engine · 按对话轮次审阅 Agent 的文件足迹</strong></p>

<p><img alt="DSH 0.2.2-rc.5" src="https://img.shields.io/badge/DSH-0.2.2--rc.5-0969DA?style=flat-square&amp;labelColor=24292F"> <img alt="Windows and Web" src="https://img.shields.io/badge/platform-Windows%20%7C%20Web-57606A?style=flat-square&amp;labelColor=24292F"> <img alt="87 tests passing" src="https://img.shields.io/badge/tests-87%20passing-1A7F37?style=flat-square&amp;labelColor=24292F"> <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-0E8A16?style=flat-square&amp;labelColor=24292F"></p>

读取 / 修改 / 新增 / 删除 / 搜索 · Git 风格 diff · 轮末保留 / 撤销 · 受保护路径守卫

</div>

---

**文件管控引擎**是一个 DeepSeek Harness（DSH）bundle。它把每个回合 Agent 读过、改过、新建、删除、搜索过的文件整理到右侧栏；本轮有文件改动时自动打开。你可以展开 diff、双击查看完整文件，并在轮末按文件或整轮「保留修改 / 撤销本轮修改」。

它适合三类场景：

- **事后确认**：Agent 说「已经改好了」，先看看它到底改了哪些文件、改了什么；
- **精确回滚**：只撤销某个文件，或撤销整轮；
- **轻量防护**：给敏感文件/目录加一道工具层守卫，并在面板里看到每条拦截记录。

> 这是**审阅与便利工具**，不是内核级沙箱或备份系统。边界见[安全边界与限制](#安全边界与限制)。

## 写在最前面

> 不建议在生产环境中依赖本插件。它由 DeepSeek Harness（DSH）辅助开发，尚未经过完整的人工代码审查和功能测试；测试(非人工)覆盖见下方「开发与测试」。

已知限制：

- **改动来源**：改动列表以 DSH 的 `workspaceChanges.summary` 为真值，并结合本轮的 `read`/`write`/`edit` 等工具调用；没有独立的全工作区快照/哈希机制。summary 不可用时会退化为工具足迹，因此非 git 跟踪的改动可能漏记或判断不准。关键修改仍应使用 Git 管理。
- **可撤销范围**：只有被插件捕获前像的文件工具修改才能撤销，包括 `write`、`edit`、`apply_patch`、`str_replace_editor` 等；MCP、PowerShell/bash、其他插件或宿主内部产生的修改可能被 summary 记为改动，但没有前像，因此不能撤销。需要可靠回滚时请使用 Git。
- **落盘内容**：`history.mode` 为 `diffs`/`full` 时，历史写入 `$DSH_HOME\state\file-control-engine\history\<session-id>\turn-<轮次>.json`；`full` 模式包含明文的前像/文件内容，`off` 模式不落盘。
- **守卫边界**：shell 的路径检查只覆盖命令文本中出现的明文路径；变量拼接、编码、命令替换等可以绕过。文件工具路径参数、canonical 解析和 `grep`/`glob` 搜索范围仍有工具层检查，但这不是内核级隔离。
- 更完整的边界见下方「安全边界与限制」。

## 功能

### 回合文件面板

- 按会话、按回合展示文件足迹：修改 `M`、新增 `A`、删除 `D`、被拦截 `B`。
- 合并同一文件的多次工具调用，面板计数与下拉列表保持一致。
- 读取、搜索、Shell 命令、被拒绝的写入分别记录，不混进「改动文件」。
- 本轮有改动结束时自动打开右侧栏；也可从右侧栏 guide 手动打开。

### Git 风格 diff

- 点击改动文件行展开 unified diff：`@@` 头、旧/新行号、新增绿底、删除红底。
- 双击有 diff 的文件行，打开独立的「文件与 diff」标签。
- 该标签使用**单栏合并视图**：完整当前文件直接铺在侧栏背景上，删除行以 `-`、新增行以 `+` 内联插入；没有左侧原文件栏和代码框，长行自动换行。
- 对「文件工具修改了、但工作区 summary 没记录」的文件（净零、被忽略、非 git 等），用捕获的前像与回合结束内容自行补算 diff，并标记「自算」。

### 轮末保留 / 撤销

- 每个改动文件行都有「保留此文件 / 撤销此文件」。
- 整轮按钮作用于仍待决定的文件；撤销前先预演、再二次确认。
- 只处理文件工具介导、插件实际捕获的 UTF-8 文本；二进制、超大、捕获失败、shell / 其他插件产生的改动会在预演中列为不可撤销。
- 撤销使用版本校验：回合结束后文件又被修改会以冲突拒绝，不会盲目覆盖。
- `history.mode: full` 时，最近一轮的 diff、文件清单和前像会落盘；重启 DSH 后仍可回放并撤销。
- 撤销写入会带上被审查会话自己的 sandbox policy；对 Windows 原子替换的偶发失败会自动重试，失败后也可再次重试。

### 受保护路径守卫

- 规则是绝对文件或目录路径；目录保护整棵子树，Windows 下不区分大小写。
- 覆盖 `read`、`read_image`、`write`、`edit`、`apply_patch`、`str_replace_editor`、`grep`、`glob`、`office_*`/`document_*`（0.3 的 Office 工具改名）、`present`、`pwsh`/`bash` 的命令文本与 workdir、`terminal_open/send`，以及 MCP 工具的字符串参数。
- 被拒绝的调用会以明确文案告诉模型：这是用户策略，所有工具与子代理都被拒绝，不要换工具或换路径重试。
- Shell 策略：
  - `scan`：命令文本命中保护路径即拒绝（默认）；
  - `deny`：存在规则时拒绝所有 shell；
  - `off`：不检查 shell。
- 同时注册同步 `tools.guard` 和异步 `tools/pre-execute`；后者会解析符号链接/目录联接后用 canonical target 再做一次判断。
- 每次拒绝都会进入本轮回合账本的「被拦截」区域。

### 可调上限，本地优先

- 内存中的回合数、前像文件数/大小/内存、落盘轮数/大小、同时展开 diff 数、整文件预览行数等都可以在设置页修改。
- 历史默认只保留最近一轮，写在本机 `$DSH_HOME/state/file-control-engine/history/`。
- 不访问网络；没有远程遥测。

## 安装

**要求**：DSH `>=0.2.2-rc.3 <0.3.0-0 || >=0.3.0-0 <0.4.0-0`。已在 DSH `0.2.2-rc.5`、`0.3.0-rc.1` 与 `0.3.0-rc.2` 的 Windows / Web GUI 完成加载与页签注册验证；完整交互仍按 [docs/VERIFY.zh.md](docs/VERIFY.zh.md) 人工验收。

这是一个本地 bundle，不发布到 npm，也没有构建步骤：

```text
DSH → Plugins → 添加插件 → 选择本目录
```

或在有 `plugin_manager` 工具的会话中：

```text
plugin_manager action: install_bundle
target: <本仓库的绝对路径>
```

安装后**重启一次 DSH** 以加载 Host 模块；浏览器端刷新页面即可。卸载时在插件管理中停用或移除本 bundle；除本插件行的配置外，插件不写 profile 数据。

## 使用

| 入口 | 用途 |
|---|---|
| 右侧栏「本轮文件」 | 当前会话的回合文件面板 |
| 右侧栏 guide | 手动打开面板 |
| 文件行单击 / 双击 | 展开 diff / 打开完整的「文件与 diff」标签 |
| 设置 →「文件管控引擎」 | 保护规则、自动打开、Shell 策略、撤销与历史上限 |
| 插件 → 本插件 → `file-control-engine` 行 → 配置 | 同一份设置表单 |
| `/sentinel`（仅用户可输入） | `list` / `block <绝对路径>` / `unblock <绝对路径>` / `status` |

## 配置

所有数值上限都在设置页可改；下面是常用的默认值：

| 设置 | 默认 | 作用 |
|---|---:|---|
| `autoOpen` | `changes` | `changes` 有改动时打开 / `always` 任意文件活动 / `off` 不自动打开 |
| `retentionTurns` | `30` | Host 内存中保留的回合记录数 |
| `protection.mode` | `on` | 是否启用受保护路径守卫 |
| `protection.shellMode` | `scan` | shell 文本检查策略 |
| `review.maxFiles` / `review.maxFileBytes` | `50` / `512 KiB` | 每轮前像文件数 / 单文件大小 |
| `review.retainTurns` | `1` | 内存中保留前像的回合数 |
| `review.maxMemoryBytes` | `32 MiB` | 每会话前像内存上限 |
| `review.selfDiff` | `true` | 对 summary 未记录的文件自行补算 diff |
| `history.mode` | `full` | `off` / `diffs`（仅 diff）/ `full`（含前像，可重启后撤销） |
| `history.turns` | `1` | 磁盘保留的已完成回合数 |
| `ui.maxOpenDiffs` | `3` | 面板同时展开的 diff 数 |
| `ui.maxFileBytes` / `ui.maxFileLines` | `2 MiB` / `5000` | 独立文件标签的预览上限 |

完整的 `review.*` / `history.*` / `ui.*` 上限见 [docs/PERFORMANCE.zh.md](docs/PERFORMANCE.zh.md)。

## 工作方式

```text
session/event ──▶ Turn ledger ──▶ merge workspaceChanges.summary ──▶ FileRow[] ──▶ 右侧栏
                      │                    │
                      │                    └─ diff / self-diff（懒加载）
                      └─ 捕获前像 ──▶ 轮末 review ──▶ keep / revert
```

- **Host** 折叠 DSH 的 durable session events，按 tool call 分类 `reads / writes / deletes / searches / shell / denied`。
- **合并**：以 `workspaceChanges.summary` 为改动真值，与工具调用合并；summary 缺失时退化为工具足迹。
- **前像**：在文件工具写入前按路径捕获一次内容，轮末冻结 after 状态。
- **历史**：轮末异步写入 JSON；不阻塞 `turn/end`。`full` 模式包含修改前内容，重启后仍可撤销。
- **守卫**：`tools.guard` 做同步兜底，`tools/pre-execute` 做异步 canonical 检查和写入前捕获。
- **撤销**：按文件/整轮预演，校验版本、受保护路径和 sandbox policy，再原子替换；Windows 原子替换失败会重试。

## 安全边界与限制

**守卫是工具层的软策略，不是安全边界。**

- 刻意混淆的 shell（变量拼接、`base64 -d`、命令替换、`$(...)` 二次求值）可以绕开文本提取；要更强保证，把 shell 策略设为 `deny`，或使用专门的安全插件。
- 本插件没有对任意 shell 输出做后置脱敏；`grep` / `glob` 在搜索范围覆盖保护路径时是直接拒绝整个搜索，而不是过滤结果。
- 技能加载、`@文件` 引用、附件、Host 内部读取等不经过工具层的消费者，不按路径拦截。
- MCP/第三方工具只做参数启发式扫描；未知的非 MCP 工具未覆盖。
- 撤销只覆盖被捕获的、文件工具介导的 UTF-8 文本修改；shell、其他插件、二进制、超大文件、捕获失败都不可撤销。
- 没有完整工作区指纹/全量备份；不要把它当作误删恢复或安全审计系统。
- `history.mode: full` 会把修改前文件内容明文写入 `$DSH_HOME`，依赖操作系统用户目录权限；不需要重启后撤销时建议用 `diffs` 或 `off`。

## 与同类插件的分工

| 需要 | 建议 |
|---|---|
| 读取/搜索/写入屏蔽、全局/项目/会话规则 | [dsh-file-shield](https://github.com/Yazzyk/dsh-file-shield) |
| 写入**落盘前**逐条接受/拒绝并看 diff | [dsh-diff-review](https://github.com/wyk4447/dsh-diff-review) |
| 持久审计、会话/CLI 回滚 | [dsh-guard / dsh-audit-rollback](https://github.com/KouzakiUmi/dsh-guard) |
| 回合级读取追踪 + 自动打开 + 精简守卫 + 轮末审查 | 本插件 |

可以同时安装。如果已经用 shield 承担屏蔽，建议把本插件 `protection.mode` 设为 `off`，只保留面板、读取追踪和轮末审查。

## 开发与测试

不依赖构建步骤。Host 代码在 `index.js` + `src/host/`，浏览器端为单文件 `client.js`。

```powershell
node --check index.js
Get-ChildItem test -Filter *.test.js | ForEach-Object { node $_.FullName }
```

Windows 沙箱下建议逐文件运行测试；`node --test test` 的子进程管道可能触发 `EPERM`。当前 87 项测试全部通过。

```text
index.js                  Host 入口：账本、守卫、路由、命令、历史
client.js                 浏览器端：右侧栏、文件标签、设置页、自动打开
src/host/                 账本、合并、捕获/撤销、守卫、规则、历史、路由
locale/                   中英文插件元数据
docs/                     需求、计划、进度、验证、性能、历史、升级
test/                     Node 内置 test runner，无第三方测试依赖
```

更多文档：

- [需求](docs/REQUIREMENTS.zh.md)
- [设计计划](docs/PLAN.zh.md)
- [实现进度](docs/PROGRESS.zh.md)
- [人工验收](docs/VERIFY.zh.md)
- [性能与上限](docs/PERFORMANCE.zh.md)
- [重启后回放与撤销](docs/HISTORY.zh.md)
- [DSH 升级评估](docs/UPGRADE.zh.md)

## English summary

File Control Engine is a DeepSeek Harness plugin that reviews one agent turn at a time: which files the agent read, modified, added, deleted or searched, with a Git-style diff, opened automatically in the right sidebar when a turn that changed files ends. It also provides a compact protected-path guard with denial audit and a turn-end keep/revert review for tool-mediated text edits. The guard is a soft tool-layer policy, not a security boundary. Workspace diffs are in-memory and unavailable after a restart; the turn activity list is rebuilt from the session log.

## 许可证

[MIT](LICENSE) © 2026 File Control Engine contributors
