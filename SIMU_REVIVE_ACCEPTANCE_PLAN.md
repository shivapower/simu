# 验收方案：simu 集成到 revive 测试验证

> 配套文档：`SIMU_REVIVE_INTEGRATION_SUMMARY.md`
> 评审基线：revive `lib/`、`tests/`、`tests/bin/simu-wrapper.sh`；simu `src/cli`、`src/ipc`、`src/daemon`、`src/config`、`src/state-machine`
> 实测端口：19712（已复现下列事实）

---

## 一、为什么需要这份验收方案（核心结论先行）

对照双方源码并实测后得出结论：**当前 `SIMU_REVIVE_INTEGRATION_SUMMARY.md` 中"3 个测试通过、集成成功"的证据不成立——这 3 个测试根本没有经过 simu。** 因此本方案的首要目标，是建立一套**能真正证明"测试流量路由到了 simu daemon"** 的验收准则，而非复用这套自证据。

---

## 二、关键发现（验收依据）

### 严重问题（必须在验收前修复/澄清）

**F1｜被声称"通过"的 3 个测试都绕过了 simu**
- `test-connection-simple.sh:12` 硬编码 `init_connection "expressvpnctl"`，而 `lib/connection.sh:25` 用第 1 个参数覆盖 `EXPRESSVPN_CMD`，**完全忽略**环境变量 → 实际调用真实 `expressvpnctl`，与 simu 无关。
- `test-monitoring-simulation.sh:13-66` 自建 `/tmp/mock_expressvpn_$$` 并 `export EXPRESSVPN_CMD=$MOCK_EXPRESSVPN`，**覆盖** wrapper → 全程不碰 simu。
- `test-auto-reconnect-mock.sh:97-183` 直接覆盖 `get_connection_state / connect_to_region / disconnect_vpn / select_region / init_connection` 等全部 ExpressVPN 边界函数，**从不调用 `$EXPRESSVPN_CMD`** → 全程不碰 simu。

→ 这 3 个测试无论 simu 是否存在/能否工作都会"通过"。**验收必须改用真正路由到 simu 的用例。**

**F2｜区域命名不一致（实测已复现连接失败）**
- wrapper `get regions` 返回 `us-new-york-1 / uk-london-1 / de-frankfurt-1 / japan-tokyo-1 / sg-singapore-1`。
- simu 的 `VALID_REGIONS`（`src/ipc/index.ts:56`）是 `usa-new-york-1 / germany-frankfurt-1 / japan-tokyo-1 / uk-london-1 / singapore-1`。
- 实测 `simu connect us-new-york-1` → `Error: Invalid region: us-new-york-1`（exit 1）。两侧仅 `uk-london-1`、`japan-tokyo-1` 重合。若 revive 用 wrapper 的 live regions 选区再连接，**大概率失败**。

### 中等问题

**F3｜wrapper 未实现 `status`**，但 revive 的 `log_vpn_state_info`（`connection.sh:530`）和 `get_status_summary`（`connection.sh:351`）会调用 `$EXPRESSVPN_CMD status`。实测 wrapper `status` → exit 1 `ERROR: Unknown command: status`。监控循环每次状态变化都会触发它（`monitoring.sh:237,264`），虽不致命但日志/状态信息失真。

**F4｜wrapper 未实现 `get vpnip` / `get pubip`**，revive 在 `get_connection_stats`、`log_vpn_state_info` 使用（`connection.sh:295,323`）。实测 → exit 1 `Unknown get subcommand: vpnip`。

**F5｜autopilot 概率漂移导致非确定性**
- `handleConnect`（`ipc/index.ts:323-326`）先 `transitionTo(Connected)` 再 `startAutopilot()`；默认矩阵（`config/index.ts:227-234`）下 Connected 有 10% → Interrupted、5% → Disconnecting，dwell 仅 1-5s。
- `handleDisconnect` 后 Disconnected 有 30% → Connecting（dwell 2-5s）。
- 即：命令返回后**立即**取状态是确定的，但**稍等数秒**状态可能自动漂移。长时监控类用例存在抖动风险。

### 次要问题

- **F6**：`monitor` 文本格式为 `"<ts> <state> <region>"`（`cli/index.ts:160`），而 `connection.sh:374` 的 `monitor_connection_state` 用锚定 `^(...)$` 解析，提取不到状态（主循环 `monitoring.sh` 只需"任意一行"触发，故主路径 OK，但该辅助函数与 simu 不兼容）。
- **F7**：simu 把 `Using EXPRESSVPNCTL_PORT=...` 写到 stderr，wrapper 用 `2>&1` 合流后会污染 `get_current_region` 的 `tail -1` 解析（脆弱点）。
- **F8**：`run-verified.sh:51` 在函数外使用 `local pid`（非法）；其 Phase 2 跑真实 VPN，超出 simu 验收范围。

---

## 三、验收维度与准则

| 维度 | 验收准则 | 对应风险 |
|---|---|---|
| D1 路由真实性 | 用例必须真正经 wrapper→simu daemon，可被"关闭 daemon 即失败"反证 | F1 |
| D2 命令契约 | revive 实际使用的每条命令（get connectionstate/region/regions、connect、disconnect、monitor、background、status、get vpnip/pubip）行为符合 revive 解析期望 | F3,F4,F6 |
| D3 区域兼容 | revive 选区集合 ⊆ simu `VALID_REGIONS`；任意被选区域 `connect` 成功 | F2 |
| D4 状态语义 | `get connectionstate` 输出裸状态、匹配 `STATE_ALL_PATTERN`；connect 后可达 Connected、disconnect 后可达 Disconnected | D2,F5 |
| D5 确定性/稳定性 | 同一用例重复 N≥10 次结果一致（或用确定性矩阵/trace 回放消除漂移） | F5 |
| D6 端到端逻辑 | 经 simu 驱动 `run_event_monitor`，能观察到"断开→重连成功"的真实日志 | F1 |
| D7 资源与隔离 | daemon 端口唯一、用后必清理、无残留进程/PID 文件 | — |
| D8 证据可信 | 每个用例留存 stdout、退出码、关键日志片段 | F1 |

---

## 四、验收测试用例（分层）

### Layer 0 — wrapper↔simu 命令契约（直连 wrapper，最关键）

每条都附"期望输出 / 退出码"，并做**负向反证**：停掉 daemon 后同命令应失败。

| 编号 | 命令 | 期望 | 通过标准 |
|---|---|---|---|
| L0-1 | `get connectionstate` | 裸状态行（`Connected`/`Disconnected`…） | 匹配 `^(Disconnected\|Connecting\|Connected\|Interrupted\|Reconnecting\|DisconnectingToReconnect)$` |
| L0-2 | `connect germany-frankfurt-1` | `Connected to germany-frankfurt-1`，exit 0 | 随后 `get connectionstate`=`Connected` |
| L0-3 | `disconnect` | `Disconnected`，exit 0 | 随后 `get connectionstate`=`Disconnected` |
| L0-4 | `get region`（已连接时） | 区域名 | = 上次 connect 的区域 |
| L0-5 | `get regions` | 区域列表 | **每一项都能被 `simu connect` 接受**（验 F2） |
| L0-6 | `background enable` | `Background mode enabled`，exit 0 | exit 0 |
| L0-7 | `monitor connectionstate` | 流式行 | connect/disconnect 时能读到新行 |
| L0-8 | `status` | （当前缺）| **判定项**：要么实现并被 revive 正确解析，要么明确标注为已知缺口（验 F3）|
| L0-9 | `get vpnip`/`pubip` | （当前缺）| 同上（验 F4）|
| L0-N | 反证：`kill daemon` 后 `get connectionstate` | 不应再返回 `Connected` | 证明 L0 确实依赖 simu |

### Layer 1 — lib 函数经 simu 的契约（设置 `EXPRESSVPN_CMD=wrapper`，**不覆盖任何函数**）

直接 source `lib/connection.sh` 并用 `init_connection "$EXPRESSVPN_CMD" ...`（注意：**禁止**像现有用例那样传 `"expressvpnctl"`）：
- L1-1 `get_connection_state` 返回合法状态
- L1-2 `connect_to_region germany-frankfurt-1` → 0，且 `is_connected` 为真
- L1-3 `disconnect_vpn` → 0，且 `is_disconnected` 为真
- L1-4 `get_current_region` 解析正确（验 F7 stderr 污染）
- L1-5 `select_region`（regions.sh，用 revive 真实配置）所选区域必须能被 simu 接受（验 D3/F2）

### Layer 2 — 端到端监控/重连（经 simu 驱动 `run_event_monitor`）

用**确定性手段**消除 autopilot 漂移（二选一，见第六节）：
- L2-1 断开触发重连：通过 `disconnect` 制造偏离，断言日志出现 `Initiating connection` 与 `Successfully connected`
- L2-2 区域故障转移：构造首次失败→换区成功
- L2-3 监控回到 watching：重连成功后回到 Connected 守候
- L2-4 挂起停止重连：suspend 后 monitor 退出

### Layer 3 — 稳定性/重复性
- L3-1：L0-2/L0-3、L1-2/L1-3 各重复 **≥10 次**，全部一致（验 D5/F5）
- L3-2：并发/端口隔离——两个 daemon 不同端口互不干扰，结束无残留

---

## 五、验收执行步骤

1. **环境准备**：确认 `simu` 可用（`which simu`）；选用独立端口（如 `SIMU_PORT=19712`，避开默认 19521 与开发实例）；`export VPN_MONITOR_HOME=/home/gong/revive`。
2. **逐层执行**：L0 → L1 → L2 → L3。每条记录 stdout、exit code、相关日志片段到 `logs/acceptance-<date>/`。
3. **反证步骤**：执行 L0-N（关闭 daemon 后命令应失败），证明用例确实依赖 simu。
4. **清理**：每个用例 `afterEach` 杀 daemon、删 `var/state/simu-daemon.pid`、确认无残留 node 进程占用端口。
5. **汇总**：产出验收报告（见第八节），逐条对照 DoD。

---

## 六、消除 autopilot 非确定性（L2/L3 前置条件，二选一）

- **方案 A（推荐，最小改动）**：为验收提供确定性 `simulator-daemon.json`——将 Connected→Connected 概率设为 1.0（或把所有自环设满），使 autopilot 不会自发漂移；需要"断开"时由测试显式 `disconnect` 注入。
- **方案 B**：使用 simu 的 **trace 回放**（`load-trace`）按预设状态序列驱动，完全确定。
- 二者都比"依赖默认概率矩阵碰运气"可靠。验收文档需声明所选方案及配置来源。

---

## 七、缺陷与待办清单（验收门槛的修复项）

| 级别 | 项 | 建议处置 |
|---|---|---|
| 必须 | F1 测试不路由 simu | 新增"真路由" E2E 用例（Layer 1/2），不要用现有 3 个自 mock 测试作为 simu 验收证据 |
| 必须 | F2 区域命名不一致 | 统一 wrapper `get regions` 输出为 simu `VALID_REGIONS`；或确保 revive 选区集合 ⊆ simu 区域 |
| 应该 | F3 缺 `status` | wrapper 增加 `status` 分支映射到 `simu status` |
| 应该 | F4 缺 `get vpnip/pubip` | wrapper 返回占位 IP 或 no-op，避免 exit 1 噪声 |
| 建议 | F7 stderr 污染 | wrapper 对 `get region` 用 `2>/dev/null`，或 simu 抑制 banner |
| 建议 | F8 run-verified.sh | 删除顶层 `local`；Phase 2 真实 VPN 移出 simu 验收范围 |
| 记录 | F6 monitor 格式 | 标注 `monitor_connection_state` 与 simu 不兼容（主循环不受影响）|

---

## 八、通过门槛（Definition of Done）

集成"验收通过"当且仅当：
1. **D1 反证成立**：所有 Layer 1/2 用例在 daemon 关闭时确实失败（证明依赖 simu），daemon 开启时通过。
2. **L0 命令契约全绿**（`status`/`get vpnip` 若不实现，须显式列为"已知限制"并经确认）。
3. **D3 区域兼容**：revive 实际选区 100% 能被 simu `connect` 接受（F2 已修复或已规避）。
4. **L2 端到端**至少 L2-1（断开→重连成功）在 simu 驱动下日志可见。
5. **L3 稳定性**：关键用例重复 ≥10 次 100% 一致；运行后无端口残留、无僵尸进程。
6. **证据齐全**：验收报告含每条用例的命令、退出码、输出/日志摘录，以及反证结果。

---

## 九、交付物

- 验收测试脚本（Layer 0–3，建议放 `revive/tests/acceptance/`，与现有自 mock 测试分离）
- 确定性配置或 trace（第六节方案 A/B 之一）
- 验收报告 `ACCEPTANCE_REPORT.md`（逐条对照 DoD）
- 缺陷修复清单跟踪（第七节）

---

## 附录 A：实测证据（端口 19712）

```text
$ simu get connectionstate            → Disconnected
$ simu get region                     → N/A
$ simu status                         → State: Disconnected / Location: N/A / Mode: autopilot / Autonomous: Yes
$ simu connect germany-frankfurt-1    → Connected to germany-frankfurt-1
$ simu connect us-new-york-1          → Error: Invalid region: us-new-york-1 (exit 1)   ← F2
$ wrapper get connectionstate         → Connected
$ wrapper status                      → ERROR: Unknown command: status (exit 1)         ← F3
$ wrapper get regions                 → us-new-york-1 / uk-london-1 / de-frankfurt-1 / japan-tokyo-1 / sg-singapore-1
$ wrapper get vpnip                   → ERROR: Unknown get subcommand: vpnip (exit 1)   ← F4
```

## 附录 B：建议执行顺序

`(c) 修复 F2/F3/F4` → `(a) 编写 Layer 0–2 真路由脚本 + 确定性配置（方案 A）` → 出报告。
原因：F2 不修，端到端用例会因区域非法而失败。
