# DSH 0.2.2-rc.5 升级影响评估

评估日期：2026-11-20
原验证基线：DSH `0.2.2-rc.3`
升级后版本：DSH `0.2.2-rc.5`（`@deepseek-ai/dsh-desktop-runtime` 0.2.2-rc.5）

## 结论

**没有破坏性影响。** 插件在 rc.5 下正常加载、路由返回 200、页签与面板正常渲染、守卫与系统提示正常工作。为适配 rc.5 的插件设置页架构，新增了 `plugins.row.config` 注册；原有顶层 `settings.section` 仍保留。

## 已核对并保持兼容的接口

| 能力 | rc.5 状态 |
|---|---|
| `ctx.tools.guard` / `tools/pre-execute` | 契约未变（`ToolGuard` 仍为同步返回 reason / denial） |
| `session/event` 的 `turn/*`、`tool/call`、`tool/result`、`workspace/changes` | 事件字段未变；`tool/result.error` 仍是 `ToolErrorInfo` 本身（`{name, code, reason}`） |
| `ctx.workspaceChanges.summary/diff` | 未变 |
| `ctx.connection.fetch.register` | 未变；插件路由在升级后返回 200 |
| 右侧栏 `sidebarRightTabs` / `sidebar.right.pane.tab` | 未变；页签仍正常注册与渲染 |
| `conversation.chat.turnTail` | 未变 |
| `settings.section` | 仍存在；本插件顶层设置页注册有效 |
| `ctx.sessions.binding` / `eventSource` | 未变；自动打开控制器工作 |

## rc.5 的变化与适配

1. **插件设置页架构变化**：rc.5 的 Plugins 页面新增 `plugins.item`（官方插件）、`plugins.bundle.config`（bundle 级）、`plugins.row.config`（行级）以及 `configForms` 服务。
   - 本插件属于本地 bundle，配置在行 `file-control-engine` 上，因此新增 `plugins.row.config` 注册，key 为 `@local/dsh-file-control-engine#file-control-engine`。
   - 效果：在「插件 → 已安装 → 本 bundle → `file-control-engine` 行」出现「配置」入口，打开同一份设置表单。
   - 顶层「设置 → 文件管控引擎」继续保留，作为更直接的入口。
2. **路由 404 的现象**：升级后首次探针请求 `/api/file-control.turns` 返回 404，原因是探针在会话尚未在本进程激活时读取；该问题与升级无关。会话激活后 `config`/`turns` 均返回 200（已实测）。
3. **模块代际**：升级会重启应用，插件模块从磁盘重新加载；此后通过启停插件行也验证了新代码生效（`/turns` 返回新增的 `changedFiles`/`readFiles` 字段）。

## 仍需注意

- 工作区比较（diff）仍来自 DSH 的 `workspaceChanges` 内存记录，**重启后不可恢复**；面板会显示「无 diff」并保留从会话日志回放的读取/修改/拦截清单。
- 若后续 DSH 再次调整 `plugins.row.config` 或 `settings.section` 契约，需复核本插件的两个设置入口。
- `engines.dsh` 仍声明 `>=0.2.2-rc.3 <0.3.0-0`，rc.5 在允许范围内；rc.3 没有 `plugins.row.config` 时该注册会被 slot 注入静默跳过，顶层设置页仍可用。
