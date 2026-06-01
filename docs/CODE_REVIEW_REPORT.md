# simu 代码评审报告

**评审日期：** 2026-05-30  
**评审范围：** `requirements.md`、`design.md`、`CLAUDE.md`、`README.md`、`.kiro/specs/expressvpnctl-simulator/`（对照）、`src/` 实现及 `package.json`  
**评审维度：** 一致性、正确性、可靠性、性能、可维护性  
**评审方式：** code-reviewer 子代理 + 关键项人工核实  

**总体结论：** **BLOCK** — 3 项 Critical、6 项 High，建议修复后再视为可交付。

---

## 评审摘要

| 严重程度 | 数量 | 状态 |
|----------|------|------|
| CRITICAL | 3    | 阻塞 |
| HIGH     | 6（#4–#9 已解决） | 警告 |
| MEDIUM   | 10+  | 信息 |
| LOW      | 见下文 | 备注 |

---

## Critical（必须修复）

### 1. SIGTERM 时未保存 trace

**文件：** `src/daemon/index.ts`（约 180–196 行）

**问题：** 文档要求收到 SIGTERM 时将当前 trace 保存为 `trace-sigterm.json`。当前信号处理仅调用 `stop()` 后退出，未调用 `saveTrace`。

**证据：**

```typescript
private setupSignalHandlers(): void {
  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    await this.stop();
    if (process.env.NODE_ENV !== 'test') {
      process.exit(0);
    }
  };
  // ...
}
```

`src/` 下无 `saveTrace('trace-sigterm.json')` 调用；`daemon.test.ts` 仅断言 daemon 停止，未断言 trace 文件。

**影响：** 容器/systemd 优雅停机时 trace 丢失；与 `requirements.md` FR-8、`README.md`、`design.md` 不符。

**建议修复：** 在 SIGTERM（可与 SIGINT 区分）路径中，于 `stop()` 前执行 `await this.saveTrace('trace-sigterm.json')`；补充集成测试验证文件存在且内容有效。

**文档依据：** `requirements.md`（Must save traces on SIGTERM）、`README.md` L400、`design.md` L308。

---

### 2. 多个 monitor 客户端导致事件重复（N² 广播）

**文件：** `src/ipc/index.ts`（约 339–365 行）

**问题：** 每次 `monitor` 请求都会 `subscribe` 一个新 observer；每个 observer 在 `onStateChange` 内向**所有** `monitorClients` 广播。N 个 monitor 订阅者 → 每个状态变化约 N² 次写入，每个客户端收到 N 份重复事件。

**证据：**

```typescript
const observer = {
  onStateChange: (state, timestamp, region) => {
    for (const client of this.monitorClients) {
      this.sendMonitorEvent(client, event);
    }
    // ...
  },
};
this.stateMachine.subscribe(observer);
```

**影响：** 多客户端同时 `simu monitor` 时输出不可用；违反 FR-5.4 流式监控预期。

**建议修复：** 采用 **Scheme A**（单桥接 observer + `monitorClients` 扇出）。详见 `design.md` § Monitor Bridge、`docs/MONITOR_FANOUT_DESIGN.md`；需求见 FR-5.4、NFR-6、KI-10。

---

### 3. CLI connect/disconnect 未写入 trace

**文件：** `src/ipc/index.ts`（291–334）、`src/state-machine/index.ts`（354–377、443–456）

**问题：** Trace 录制仅在自主/回放定时器回调中调用 `traceRecorder`，`transitionTo()` 本身不录制。IPC `handleConnect` / `handleDisconnect` 直接调用 `transitionTo`，不经过录制路径。

**证据：** `handleConnect` / `handleDisconnect` 仅 `transitionTo`；`traceRecorder` 在 `scheduleNextTransition` 与 `scheduleNextPlaybackTransition` 中调用。

**影响：** `save-trace` 遗漏手动 connect/disconnect；与 kiro 需求 1.17（CLI 触发的转换应被记录）不符。

**建议修复：** 在 `transitionTo` 中当 `stateChanged` 时调用 recorder；或在 IPC 处理器在成功 connect/disconnect 后显式 `recordEntry`。

---

## High（应尽快处理）

### 4. Daemon 未使用 `simulator-daemon.json` 的 IPC 配置 — **RESOLVED**

**文件：** `src/daemon/index.ts`、`src/cli/index.ts`、`src/config/index.ts`

**问题：** Daemon 绑定端口/主机来自 CLI 构造参数；CLI 读取**客户端**配置 `simulator-client.json` 或 `EXPRESSVPNCTL_PORT`。`loadConfig()` 主要加载 `simulation.transitions`，未将 `config.ipc` 应用于 daemon 监听。

**影响：** 仅修改 daemon 配置文件的 `ipc.port` 无效；daemon/client 端口易漂移且难排查。

**修复（KI-11）：** `loadConfig()` 保存 `ipc` → `getDaemonIpc()`；`IPCServer` 在 `start()` 内创建；`resolveIpcConfig()` 优先级链；`simu daemon` 不再注入 client IPC；CLI 连接失败提示；测试覆盖。

**状态：** RESOLVED（见 `requirements.md` KI-11 与 Prevention）

---

### 5. Monitor observer 泄漏 — **RESOLVED**

**文件：** `src/ipc/index.ts`（339–365、195–197）

**问题：** 每个 monitor 请求订阅 observer，socket 关闭时仅从 `monitorClients` 删除，未 `stateMachine.unsubscribe(observer)`。

**影响：** 长期运行 daemon 积累无效 observer；放大 Critical #2，增加内存占用。

**修复（KI-12）：** 与 Critical #2 同源，由 **Monitor Bridge（Scheme A）** 一并解决：全进程至多一个 `monitorBridgeObserver`；`removeMonitorClient` / `fanOutMonitorEvent` / `IPCServer.stop()` 在 `monitorClients` 为空时调用 `teardownMonitorBridge()` → `unsubscribe`。无需「每 socket 一个 observer」方案。

**状态：** RESOLVED（见 `requirements.md` KI-12；实现与 KI-10 共用 `design.md` § Monitor Bridge 生命周期）

---

### 6. disconnect 后 region 未清空 — **RESOLVED**

**文件：** `src/ipc/index.ts`、`src/state-machine/index.ts`

**问题：** `disconnect` 转到 `Disconnected` 但未清除 `currentRegion`。`status` 使用 `data.region || 'N/A'`，断开连接后仍可能显示旧 region。

**影响：** 违反 FR-5.1（未连接时应为 N/A）；误导依赖 `status` / `get region` 的自动化脚本。

**修复（KI-13）：** 在 `StateMachine.transitionTo()` 中，当目标状态为 `Disconnected` 时强制 `currentRegion = null`（覆盖 IPC、autopilot、playback 所有路径）；trace/monitor 的断开条目携带 `region: null`。

**状态：** RESOLVED（见 `requirements.md` KI-13）

---

### 7. `get region` 在 region 为 null 时无输出 — **RESOLVED**

**文件：** `src/cli/index.ts`（约 517–518 行）

**问题：** `else if (subCommand === 'region' && data.region)` 在 `region === null` 时不打印，用户得不到 `N/A`。

**修复（KI-14）：** `subCommand === 'region'` 时始终 `writeOutput(data.region ?? 'N/A')`；与 KI-13（断开后 `region: null`）配合满足 FR-5.1。

**状态：** RESOLVED（见 `requirements.md` KI-14）

---

### 8. `output.format` 客户端配置未使用 — **RESOLVED**

**文件：** `src/config/index.ts`、`src/cli/index.ts`

**问题：** `ClientConfig.output.format`（`text` | `json`）已定义并持久化，CLI 未读取。

**影响：** 无效配置项；README 提及 `human` 格式，代码中不存在。

**修复（KI-15）：** CLI 通过 `resolveClientSettings()` 读取 `simulator-client.json` 的 `output.format`；`status`/`get`/`connect`/`disconnect`/`save-trace`/`load-trace`/`monitor` 使用统一格式化函数（`text` 人类可读行，`json` 单行 JSON）。非法值回退 `text`。

**状态：** RESOLVED（见 `requirements.md` KI-15、`README.md` Configuration）

---

### 9. `probabilityTolerance` 被忽略 — **RESOLVED**

**文件：** `src/config/index.ts`

**问题：** 校验始终使用硬编码 `PROBABILITY_TOLERANCE = 0.01`；配置文件中的 `simulation.probabilityTolerance` 未参与 `validateMatrix()`。

**影响：** 用户修改 daemon 配置中的 tolerance 无效。

**修复（KI-16）：** `loadConfig()` 经 `resolveProbabilityTolerance()` 加载并校验；`validateMatrix()` / `loadConfig` 概率和检查与 `saveDaemonConfig()` 均使用实例 `probabilityTolerance`；新增 `getProbabilityTolerance()`。

**状态：** RESOLVED（见 `requirements.md` KI-16）

---

## Medium / Low

- **GUI 路径遍历：** `src/gui/index.ts` — `path.normalize(url)` 可能允许绝对路径逃出静态资源根目录；应限制在 `__dirname` 下。
- **命名不一致：** 代码/trace 使用 `playback`；需求/文档使用 `playbook`。
- **`get` 命令：** CLI/IPC 已实现，README FR-5 与 requirements IPC 列表未列出。
- **README 破损：** 约 329–333 行 JSON/markdown 结构错误（孤立 `"output"` 块）。
- **Trace 元数据：** `TraceManager` 中 `mode` 恒为 `'autopilot'`，进入 playback 时未更新。
- **类型绕过：** `src/ipc/index.ts` 使用 `(stateMachine as any).startPlayback`。
- **信号处理：** `process.removeAllListeners('SIGINT'|'SIGTERM')` 可能移除无关监听器。
- **Windows：** README 声称 readline SIGINT；`src/cli`、`src/daemon` 无对应实现。
- **IPC `error` 监听：** `listen` 之后注册，存在极小竞态窗口。
- **DRY：** `VALID_REGIONS` 在 `state-machine` 与 `ipc` 重复定义。
- **Autonomous 状态语义：** `isAutonomousMode()` 表示定时器是否在跑，非“是否 autopilot 模式”，可能造成 `Autonomous: No` 误解。

---

## 文档与实现不一致

| 文档 A | 文档 B / 代码 | 建议 |
|--------|----------------|------|
| `requirements.md` / `design.md`：SIGTERM 保存 `trace-sigterm.json` | `daemon/index.ts` 未实现 | 实现或删除文档描述 |
| `README.md`：daemon/client 共享单一配置结构 | `config/index.ts`：daemon 仅 `simulation.*`，client 为 IPC + `output` | 更新 README 为双文件 schema |
| ~~`README.md`：`output.format: "human"`~~ | 代码：`'text' \| 'json'`，默认 `text` | **已修复（KI-15）**：CLI 读取并应用；文档仅 `text`/`json` |
| 需求：模式名 `playbook` | 代码：`'playback'` | 统一术语；status 可对外别名 |
| `design.md`：默认 `simulator.json` | 代码：`simulator-daemon.json` | 更新 design |
| `.kiro/design.md`：`client.json` | 代码：`simulator-client.json` | 更新 kiro 路径 |
| NFR：daemon 配置拥有 IPC + simulation | ~~Daemon IPC 实际来自 client 配置经 CLI 传入~~ | **已修复（KI-11）**：daemon 仅读 `simulator-daemon.json` |
| README：Windows readline SIGINT | 无实现 | 删除或实现 |
| FR-5.1：未连接 location 为 N/A | ~~disconnect 保留旧 region~~ | **已修复（KI-13）**：`Disconnected` 时 `region` 为 `null` |
| FR-6 IPC 命令列表无 `get` | `ipc/index.ts` 支持 `get` | 补文档或移除命令 |

---

## 正面观察

1. **自环转换处理正确：** `transitionTo` 仅在 `stateChanged` 时通知 observer；自主路径的 trace 录制跳过自环，与 `CLAUDE.md` 一致。
2. **Monitor 客户端优雅退出：** 100ms 排空、unsubscribe、`socket.end()`、stdout flush（`cli/index.ts`）设计合理。
3. **配置体系较完整：** 遗留 `simulator.json` 迁移、转移矩阵校验、daemon/client 分离与自动创建默认配置。

---

## 建议修复顺序

1. Monitor：单 observer + 按 socket 清理（Critical #2、High #5）— **KI-10 / KI-12 已解决**
2. SIGTERM：`saveTrace('trace-sigterm.json')` + 测试（Critical #1）
3. 手动 connect/disconnect 写入 trace（Critical #3）
4. ~~disconnect 清 region / `get region` N/A~~ — **High #6 / KI-13、High #7 / KI-14 已解决**
5. ~~Daemon 读取 daemon 配置的 `ipc`~~ — **High #4（KI-11）**；~~`probabilityTolerance` 从配置加载~~ — **High #9（KI-16）已解决**
6. 文档与 `playbook`/`playback`、双配置 schema 对齐

---

## 经验教训与预防措施（High #9 / KI-16）

| 类型 | 内容 |
|------|------|
| **根因** | 校验常量与配置字段同名不同源；`loadConfig` 只应用 transitions，忽略 `simulation.probabilityTolerance` |
| **教训** | 配置文件中每个 simulation 字段都应有明确的加载点与消费点（校验、保存、getter） |
| **预防** | 测试：宽松 tolerance 允许近 1.0 的和；严格 tolerance 拒绝同一矩阵 |

---

## 经验教训与预防措施（High #8 / KI-15）

| 类型 | 内容 |
|------|------|
| **根因** | 配置项已建模但未接入 CLI 输出路径；配置与行为脱节 |
| **教训** | 客户端配置字段必须在读取层（`resolveClientSettings`）与消费层（各 command handler）成对落地 |
| **预防** | 为 `text`/`json` 各加格式化单测；集成测试 mock `outputFormat: 'json'` |

---

## 经验教训与预防措施（High #7 / KI-14）

| 类型 | 内容 |
|------|------|
| **根因** | CLI 用 `data.region` 真值判断代替「请求了 region 字段」；`null` 被当成无输出 |
| **教训** | 脚本型子命令按字段语义输出；未连接用 `N/A` 显式占位，不依赖 truthy 检查 |
| **预防** | `get region` 集成/CLI 测试：断开后 stdout 为 `N/A\n` |

---

## 经验教训与预防措施（High #6 / KI-13）

| 类型 | 内容 |
|------|------|
| **根因** | `transitionTo` 默认保留 `currentRegion`，未把「未连接」与「无 region」建模为不变量 |
| **教训** | 领域状态（Disconnected）应在状态机层统一清空从属数据（region），不要只在 CLI 输出层用 `N/A` 掩盖 |
| **预防** | FR-5.1/FR-5.3 与 `transitionTo` 测试：进入 `Disconnected` 后 `getCurrentRegion()` 必须为 `null` |

---

## 经验教训与预防措施（High #5 / KI-12）

| 类型 | 内容 |
|------|------|
| **根因** | Monitor 订阅生命周期与「每个 monitor 命令」绑定，而非与 IPC 服务对 monitor 的拥有权绑定 |
| **教训** | 有 subscribe 就必须有对称的 teardown 路径；优先用单桥接 + 客户端注册表，而不是每连接一个 observer |
| **预防** | 设计 invariant I2/I3（`design.md` Monitor Bridge）；集成测试断言 `unsubscribe` 在末客户端断开与 `stop()` 时触发 |

---

## 经验教训与预防措施（High #4 / KI-11）

| 类型 | 内容 |
|------|------|
| **根因** | 配置所有权与运行时行为不一致；IPC 在 `loadConfig` 之前绑定；`simu daemon` 误用 client 配置 |
| **教训** | 监听方只读 daemon 文件；连接方只读 client 文件；先加载配置再创建监听 socket |
| **预防** | NFR-4 明确 daemon 仅读 `simulator-daemon.json`；`design.md` IPC 优先级表；测试隔离 `EXPRESSVPNCTL_PORT`；代码评审检查 IPC 配置来源 |
| **验证** | `daemon.test.ts` 从 daemon json 绑定端口；`config-core.test.ts` `getDaemonIpc`；全量 390 tests pass |

---

## 评审文件清单

| 类别 | 路径 |
|------|------|
| 需求 | `requirements.md`、`.kiro/specs/expressvpnctl-simulator/requirements.md` |
| 设计 | `design.md`、`.kiro/specs/expressvpnctl-simulator/design.md` |
| 指南 | `CLAUDE.md` |
| 用户文档 | `README.md` |
| 入口 | `src/index.ts` |
| CLI | `src/cli/index.ts` |
| Daemon | `src/daemon/index.ts` |
| IPC | `src/ipc/index.ts` |
| 状态机 | `src/state-machine/index.ts` |
| 配置 | `src/config/index.ts` |
| Trace | `src/trace/index.ts` |
| GUI | `src/gui/index.ts` |
| 包配置 | `package.json` |

---

*本报告由 Cursor code-reviewer 子代理生成，并经关键项对照源码核实。*
