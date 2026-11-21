# 落盘历史与重启后回滚

## 目标

把**最近一轮已完成回合**的文件清单、diff 与（可选）修改前内容写到磁盘，使 DSH 重启后仍能：

1. 在右侧栏回放该轮的文件访问与 diff；
2. 对该轮执行「保留 / 撤销」审批；
3. 在文件未被轮后修改时恢复修改前内容。

默认 `history.mode: full`（含前像，可撤销），默认只保留 **1 轮**。

## 存储

```
$DSH_HOME/state/file-control-engine/history/
  <sanitized-session-id>/
    turn-<turn>.json
```

- 每轮一个 JSON 文件；默认 `history.turns = 1`，因此通常只有一个文件。
- 原子写：先写 `*.tmp-<pid>-<time>`，再 rename 覆盖。
- 文件内容是该轮的完整浏览器载荷（文件行、读取/搜索/shell/拦截、计数）+ `summary` + `diffs` + `review.captures`。
- 不写入会话日志，不修改 DSH 的会话文件。

## 写入时机

`turn/end` 事件后异步执行：

1. 等待 capture 的前像冻结（`afterExists` / `afterVersion`）；
2. 读取 `workspaceChanges.summary`，为每个文件取 diff；
3. 序列化并执行上限裁剪（先丢 diff，再裁前像）；
4. 原子写入，按 `history.turns` / `history.maxSessionBytes` 清理旧文件。

写入失败只记录 Host 日志，不影响回合结束；下一轮可继续。

## 重启后读取

- 若会话仍 live，但 `workspaceChanges` 已失效：`/turn` 回退到持久化 payload（`persisted: true`，`degraded: ['from-history']`）。
- 若会话不 live：`/turns`、`/turn`、`/diff` 直接读持久化文件（只读路径不需要 live session）。
- 审查：`preview` / `keep` / `revert` 使用持久化的 captures；`keep`/`revert` 完成后同步更新 JSON 中的 `review.status`。
- 撤销前重新 `stat` 当前文件，与持久化的 `afterVersion` 比对；不一致以 `REVERT_CONFLICT` 拒绝。

## 上限与隐私

所有上限均可在设置页修改：

| 键 | 默认 | 说明 |
|---|---|---|
| `history.mode` | `full` | `off` / `diffs`（只存 diff，不存前像）/ `full` |
| `history.turns` | 1 | 磁盘保留的已完成回合数 |
| `history.maxFiles` | 50 | 每轮最多取 diff 的文件数 |
| `history.maxFileBytes` | 512 KiB | 落盘前像单文件上限 |
| `history.maxDiffBytes` | 1 MiB | 单个 diff 上限 |
| `history.maxTurnBytes` | 4 MiB | 单轮载荷上限 |
| `history.maxSessionBytes` | 32 MiB | 每会话载荷上限 |

`full` 会把**修改前文件内容**写到 `$DSH_HOME`。这是本机用户目录，不会上传网络；不需要重启后撤销时建议切换到 `diffs` 或 `off`，或下调上限。历史文件不自动加密，依赖操作系统用户目录权限。

## 仍不能撤销的情况

- shell / terminal / MCP / 其他插件产生的改动（可能出现在 summary，但没有前像）；
- 二进制、超大、捕获失败或超过内存/磁盘上限的文件；
- 回合结束后文件又被修改（版本不匹配）；
- `history.mode` 为 `diffs`/`off`，或该轮已被保留策略淘汰；
- 受保护路径仍按规则拒绝撤销。

## 实现位置

- `src/host/history.js`：存储、裁剪、diff 获取、payload；
- `src/host/capture.js`：前像捕获、内存上限、冻结、从 payload 审查/撤销；
- `src/host/routes.js`：live/持久化回退；
- `index.js`：`turn/end` 钩子；
- 设置页：`history.*`、`review.*`、`ui.maxOpenDiffs` 等。
