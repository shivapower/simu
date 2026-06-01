# Simu vs ExpressVPNCTL 对比分析报告

## 执行日期
2026-05-22

## 测试的命令
本报告仅对比 simu 和 expressvpnctl 支持的相同命令：
- `status` - 显示连接状态
- `connect [region]` - 连接到VPN
- `disconnect` - 断开连接
- `monitor connectionstate` - 监控状态变化

---

## 1. Status 命令对比

### ExpressVPNCTL 输出
```
Disconnected

Location: turkey
Network Lock: enabled when connected
Split Tunnel: disabled
```

### Simu 输出
```
State: Disconnected
Region: usa-new-york-1
Mode: autopilot
Autonomous: Yes
```

### 差异分析

| 项目 | ExpressVPNCTL | Simu | 改进建议 |
|------|--------------|------|---------|
| 状态显示 | 单独一行 | `State: <value>` 格式 | - |
| Location/Region | `Location: turkey` | `Region: usa-new-york-1` | 字段名应统一为 `Location:` 以匹配 expressvpnctl |
| 网络锁定信息 | `Network Lock: enabled when connected` | ❌ 不支持 | 建议添加 `Network Lock` 字段 |
| Split Tunnel | `Split Tunnel: disabled` | ❌ 不支持 | 建议添加 `Split Tunnel` 字段 |
| 协议信息 | `Protocol in use: LightwayTcp` | ❌ 不支持 | 可选添加协议信息 |
| Mode/Autonomous | ❌ 不存在 | `Mode: autopilot` / `Autonomous: Yes` | 这些是 simu 特有的，可以保留 |

### 建议改进
1. **统一字段名**: 将 `Region:` 改为 `Location:` 以匹配 expressvpnctl
2. **添加网络锁定字段**: 添加 `Network Lock: disabled/enabled` 行
3. **添加 Split Tunnel 字段**: 添加 `Split Tunnel: disabled/enabled` 行
4. **保持 simu 特有字段**: `Mode` 和 `Autonomous` 是模拟器特有的，可以保留

---

## 2. Connect 命令对比

### ExpressVPNCTL 输出 (连接成功)
```
Connected to Smart (hong-kong-1)

Protocol in use: LightwayTcp
Network Lock: enabled when connected
Split Tunnel: disabled
```

### Simu 输出 (连接成功)
```
Connected to usa-new-york-1
```

### 差异分析

| 项目 | ExpressVPNCTL | Simu | 改进建议 |
|------|--------------|------|---------|
| 消息格式 | `Connected to <region>` | `Connected to <region>` | ✅ 格式一致 |
| 智能位置支持 | `smart` 关键字 | ❌ 不支持 | 建议添加 `smart` 支持 |
| 协议信息 | 显示协议 | ❌ 不显示 | 可选添加 |
| 网络锁定 | 显示状态 | ❌ 不显示 | 可选添加 |
| Split Tunnel | 显示状态 | ❌ 不显示 | 可选添加 |

### 建议改进
1. **添加 smart 位置支持**: 允许用户使用 `connect smart` 连接到智能位置
2. **保持简洁输出**: simu 的单行输出更简洁，适合模拟器场景

---

## 3. Disconnect 命令对比

### ExpressVPNCTL 输出
```
Disconnected

Location: turkey
Network Lock: enabled when connected
Split Tunnel: disabled
```

### Simu 输出
```
Disconnected
```

### 差异分析

| 项目 | ExpressVPNCTL | Simu | 改进建议 |
|------|--------------|------|---------|
| 消息格式 | `Disconnected` + 状态行 | `Disconnected` | Simu 更简洁 |
| 后续状态信息 | 显示完整状态 | ❌ 不显示 | 可选显示完整状态 |

### 建议改进
1. **保持简洁**: simu 的单行输出适合模拟器场景，无需更改

---

## 4. Monitor 命令对比

### ExpressVPNCTL 输出
```
Disconnected
```

**注意**: expressvpnctl 的 `monitor connectionstate` 命令会持续输出当前状态，但每次只输出一行状态文本。

### Simu 输出
```json
{"state":"Disconnected","timestamp":"2026-05-21T11:00:19.528Z","region":null}
{"state":"Connecting","timestamp":"2026-05-21T11:00:20.123Z","region":null}
{"state":"Connected","timestamp":"2026-05-21T11:00:25.456Z","region":"usa-new-york-1"}
```

### 差异分析

| 项目 | ExpressVPNCTL | Simu | 改进建议 |
|------|--------------|------|---------|
| 输出格式 | 纯文本 (状态名) | NDJSON (JSON 对象) | 格式完全不同 |
| 时间戳 | ❌ 不显示 | ✅ 显示 ISO8601 格式 | ✅ simu 更好 |
| Region 信息 | ❌ 不显示 | ✅ 显示 | ✅ simu 更好 |
| 多行输出 | ✅ 持续输出 | ✅ 持续输出 | ✅ 一致 |

### 建议改进
1. **保持 NDJSON 格式**: simu 的 JSON 格式比 expressvpnctl 的纯文本更结构化，更适合程序化处理
2. **保持时间戳**: 时间戳对监控非常有用
3. **保持 region 信息**: region 信息有助于追踪连接位置

---

## 5. 命令列表对比

### ExpressVPNCTL 支持但 Simu 不支持的命令
- `background` - 后台模式管理
- `dedicatedip` - 专用 IP 管理
- `get` - 获取各种信息 (allowlan, autoconnect, blockAds, blockAdult, blockAll, blockMalicious, blockTrackers, connectionstate, debuglogging, networklock, protocol, region, regions, splittunnel)
- `set` - 设置各种配置
- `speedtest` - 速度测试

### Simu 特有的命令
- `daemon` - 启动守护进程 (expressvpnctl 没有显式的 daemon 命令)

---

## 6. 状态值对比

### ExpressVPNCTL 状态值
- Disconnected
- Connecting
- Connected
- Interrupted
- Reconnecting
- DisconnectingToReconnect
- Disconnecting

### Simu 状态值
- Disconnected
- Connecting
- Connected
- Interrupted
- Reconnecting
- DisconnectingToReconnect
- Disconnecting

**结论**: ✅ 状态值完全一致

---

## 7. 地区列表对比

### ExpressVPNCTL 实际支持的地区
- smart (智能位置)
- hong-kong-1, hong-kong-2
- taiwan-3
- japan-osaka, japan-shibuya, japan-tokyo, japan-yokohama
- guam
- india-(via-singapore), india-(via-uk)
- south-korea-2
- singapore-cbd, singapore-jurong, singapore-marina-bay
- australia-perth, australia-adelaide, australia-sydney, australia-melbourne, australia-sydney-2, australia-brisbane, australia-woolloomooloo
- philippines
- indonesia
- vietnam
- new-zealand
- usa-san-francisco, usa-los-angeles-1, usa-los-angeles-2, usa-phoenix
- ... (更多地区)

### Simu 支持的地区
- usa-new-york-1 (默认)
- germany-frankfurt-1
- japan-tokyo-1
- uk-london-1
- singapore-1

### 差异分析
1. simu 只支持 5 个地区，而 expressvpnctl 支持数十个
2. simu 的地区命名与 expressvpnctl 部分匹配 (`japan-tokyo-1` vs `japan-tokyo`)
3. simu 缺少 `smart` 智能位置

### 建议改进
1. **扩展地区列表**: 添加更多 expressvpnctl 支持的地区
2. **添加 smart 支持**: 添加 `smart` 作为智能位置选项
3. **统一命名**: 确保地区命名与 expressvpnctl 一致

---

## 总结与优先级建议

### 高优先级改进 (影响用户体验)
1. **Status 命令**: 将 `Region:` 改为 `Location:`
2. **Status 命令**: 添加 `Network Lock` 字段
3. **Status 命令**: 添加 `Split Tunnel` 字段
4. **Connect 命令**: 添加 `smart` 智能位置支持
5. **扩展地区列表**: 添加更多 expressvpnctl 支持的地区

### 中优先级改进 (可选)
1. **Monitor 命令**: 添加纯文本输出选项 (兼容 expressvpnctl)
2. **Status/Connect 命令**: 添加协议信息

### 低优先级改进 (增强功能)
1. **添加 get 命令支持**: 支持 `get allowlan`, `get autoconnect`, `get networklock` 等
2. **添加 set 命令支持**: 支持 `set networklock`, `set protocol` 等
3. **添加 speedtest 命令**: 模拟速度测试功能

---

## 测试方法

要验证这些改进，执行以下步骤：

```bash
# 1. 确保 expressvpnctl 已断开
expressvpnctl disconnect

# 2. 测试 status 命令
expressvpnctl status

# 3. 测试 connect 命令
expressvpnctl connect smart

# 4. 测试 status 命令 (连接后)
expressvpnctl status

# 5. 测试 monitor 命令
timeout 3 expressvpnctl monitor connectionstate

# 6. 测试 disconnect 命令
expressvpnctl disconnect

# 7. 确保已断开
expressvpnctl status
```

**重要**: 每次运行 expressvpnctl 命令后，确保执行 `expressvpnctl disconnect` 以避免网络中断。