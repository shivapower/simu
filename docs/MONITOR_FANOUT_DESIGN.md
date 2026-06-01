# Monitor 扇出修复设计（Critical #2）

**状态：** 已实现（Scheme A）  
**关联需求：** `requirements.md` FR-5.4、NFR-6、KI-10  
**关联设计：** `design.md` § Architecture Principles、§ Monitor Bridge  
**评审来源：** `docs/CODE_REVIEW_REPORT.md` Critical #2  

---

## 1. 背景

### 1.1 缺陷

当前 `IPCServer.handleMonitor` 在每次 `monitor` 请求时：

1. `stateMachine.subscribe(新 observer)`
2. 新 observer 的 `onStateChange` 遍历 **全部** `monitorClients` 并写入

N 个 monitor 连接 → N 个 observer → 每次可观测变化产生 **N²** 次 `socket.write`，每个客户端收到 **N** 条完全相同的 NDJSON。

### 1.2 与 KI-7 的区别

| 类型 | 问题 | 层级 | 状态 |
|------|------|------|------|
| KI-7 语义重复 | 矩阵自环不应 emit | `transitionTo` / `shouldEmitChange` | 已解决 |
| KI-10 拓扑重复 | 同一 emit 向同一 socket 写 N 次 | IPC `handleMonitor` | 本文档 |

两者均需满足，用户才不看到「完全重复的状态变化通知」。

---

## 2. 新增需求摘要

### FR-5.4 增补

- 任一 monitor 对**同一次**可观测变化不得收到多条语义完全相同的 `MonitorEvent`（相同 `timestamp`、`state`、`region`）。
- 多客户端并发 monitor：每个客户端对每次变化恰好 **1** 条（扇出，非叠乘）。
- 同连接重复 `monitor` 不得增加重复投递路径。
- 连接关闭后停止写入并清理订阅。

### NFR-6 架构原则

1. **极简** — 最少组件满足需求  
2. **高效** — 避免 O(N²) 等多plicative 工作  
3. **高可靠** — 生命周期显式、可数不变量可测  

**方案选择：** 在可行方案中采用 **Scheme A（单桥接 Observer）**，因其最符合 NFR-6。

---

## 3. 方案决策

| 方案 | 描述 | 状态机 subscribe | 每事件总 write | 符合 NFR-6 |
|------|------|------------------|--------------|------------|
| **A（选用）** | 单 `monitorBridgeObserver` + `Set<Socket>` 扇出 | 0 或 1 | N | ✅ 极简/高效/可靠 |
| B | 每 socket 一个 observer，只写自身 | N | N | △ 回调次数 N |
| C | 保持多 observer + 客户端去重 | N | N² | ❌ |

**正式选择：Scheme A。**

---

## 4. Scheme A 详细设计

### 4.1 拓扑

```
┌─────────────────────────────────────────────────────────┐
│ IPCServer                                               │
│   monitorClients: Set<Socket>     ← 投递目标（0..N）     │
│   monitorBridgeObserver           ← 唯一桥接（0..1）     │
│                                                         │
│   ensureMonitorBridge()                                 │
│   teardownMonitorBridge()                               │
│   fanOutMonitorEvent(event)                             │
└─────────────────────────────────────────────────────────┘
          ▲ 单次 onStateChange
          │
┌─────────┴─────────┐
│   StateMachine    │  shouldEmitChange → 通知 observers
└───────────────────┘
```

### 4.2 不变量

| ID | 不变量 |
|----|--------|
| I1 | 每次 `shouldEmitChange`，每个活跃 monitor socket **至多 1** 条语义相同的事件 |
| I2 | IPC 拥有的 monitor 相关 state-machine observer **至多 1** |
| I3 | `monitorClients` 为空时，bridge 已从状态机 `unsubscribe` |
| I4 | 同一 socket 再次 `monitor` 不增加 bridge 订阅（可选：仅重发当前状态快照） |
| I5 | 不在 IPC 层二次过滤 emit；依赖状态机 `shouldEmitChange` |

### 4.3 数据结构

```typescript
// 概念模型（实现时置于 IPCServer）
private monitorClients: Set<net.Socket>;
private monitorBridgeObserver: IStateObserver | null;
```

### 4.4 `monitorBridgeObserver.onStateChange`

```text
1. 构造 MonitorEvent { timestamp ISO, state, region }
2. for (client of monitorClients):
     if (client 可写且未 destroy)
       sendMonitorEvent(client, event)   // 每 client 恰好 1 次
     else
       可选：从 Set 移除死连接
```

**禁止：** 在 `handleMonitor` 内再 `subscribe` 匿名 observer。

### 4.5 `handleMonitor` 流程

```text
收到 command=monitor, socket=S

若 S 有效:
  monitorClients.add(S)              // Set 幂等
  ensureMonitorBridge()            // 仅首次 subscribe
  sendInitialSnapshot(S)           // 1 条当前状态（不计入 I1 的“变化”重复约束）
  返回 ok

若 S 为 null（部分单元测试）:
  ensureMonitorBridge()            // 仅建立桥，不 fan-out
  返回 ok
```

**删除：**

- 每请求 `subscribe(新 observer)`
- observer 内 `!monitorClients.has(socket)` 补写分支

### 4.6 生命周期

| 事件 | 动作 |
|------|------|
| 首个 socket 加入 `monitorClients` | `ensureMonitorBridge()` |
| socket `close` / `error` / write 失败 | `delete(socket)`；若 Set 空 → `teardownMonitorBridge()` |
| `IPCServer.stop()` | 对所有 monitor socket `end()`；`teardownMonitorBridge()` |

### 4.7 复杂度（每次可观测变化）

| 指标 | 修复前 | Scheme A |
|------|--------|----------|
| 状态机回调 | N | **1** |
| socket write 总数 | N² | **N** |
| 每客户端收到条数 | N | **1** |

---

## 5. 边界情况

| 场景 | 行为 |
|------|------|
| 2 个 CLI 同时 monitor | 各 1 条/变化 |
| 同连接 2 次 monitor | 不倍增；可再发 1 条快照 |
| 客户端断线未显式 disconnect | `close` 清理 + 可能 teardown |
| 矩阵自环（同状态同 region） | 状态机不 emit → bridge 不触发 |
| Connected 换 region | 1 次 emit → 每 socket 1 条 |

---

## 6. 测试计划（实现时）

1. **双客户端基数：** 2× `monitor` + 1 次 `transitionTo` → 每 client 事件数 = 初始快照 + 1（或严格断言变化后 +1）  
2. **subscribe 次数：** 真实 server 上 2 次 monitor → `subscribe` **1** 次（mock 测试同步修改）  
3. **断开 teardown：** disconnect 后 `transitionTo` → 旧 socket 0 条；`unsubscribe` 在 Set 空时调用  
4. **同 socket 重复 monitor：** 1 次变化 → 该 socket 仅 1 条变化事件  

---

## 7. 实施清单

- [x] `ensureMonitorBridge` / `teardownMonitorBridge` / `fanOutMonitorEvent`
- [x] 重写 `handleMonitor`
- [x] `socket.on('close')` 与 `stop()` 中 teardown
- [x] 更新 `ipc-server.test.ts`（multiple monitor 期望改为 subscribe ×1）
- [x] 加强 `ipc-integration.test.ts` 基数断言
- [x] `npm test` 全量通过（388 tests）

---

## 8. 文档同步

| 文件 | 变更 |
|------|------|
| `requirements.md` | FR-5.4、NFR-6、KI-10 |
| `design.md` | Architecture Principles、Monitor Bridge、Monitor Command Flow、Issue 8 |
| 本文档 | Scheme A 选定与细节 |

---

*方案 A 已在 `src/ipc/index.ts` 实现并通过测试。*
