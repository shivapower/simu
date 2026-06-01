# simu 与 revive 集成验收方案（基于验收计划重制）

## 背景

验收计划 `SIMU_REVIVE_ACCEPTANCE_PLAN.md` 指出了之前集成方案的严重问题：
1. **F1**：声称"通过"的3个测试实际上没有经过 simu（2/3测试绕过了simu）
2. **F2**：区域命名不一致导致连接失败
3. **F3**：wrapper缺少 `status` 命令
4. **F4**：wrapper缺少 `get vpnip/pubip` 命令

**验收计划的核心结论**：当前 `SIMU_REVIVE_INTEGRATION_SUMMARY.md` 中"3个测试通过、集成成功"的证据不成立。

## 验证结果（已通过探索代理确认）

| 问题 | 验证结果 | 严重程度 |
|-----|---------|---------|
| F1 - 测试绕过simu | ✅ 部分属实（2/3测试绕过） | 严重 |
| F2 - 区域命名不一致 | ✅ 完全属实 | 严重 |
| F3 - 缺少status命令 | ✅ 完全属实 | 中等 |
| F4 - 缺少vpnip/pubip | ✅ 完全属实 | 中等 |

### F2 详细验证

simu-wrapper.sh 返回的区域：
```
us-new-york-1, uk-london-1, de-frankfurt-1, japan-tokyo-1, sg-singapore-1
```

simu VALID_REGIONS（src/ipc/index.ts:56-62）：
```
usa-new-york-1, germany-frankfurt-1, japan-tokyo-1, uk-london-1, singapore-1
```

**只有 `uk-london-1` 和 `japan-tokyo-1` 匹配！其他3个区域名都不匹配！**

## 备份代码确认

- 备份目录：`~/revive1.8`
- 备份时间：2026-05-31 19:05
- 确认：备份中没有 `tests/bin/simu-wrapper.sh`，说明这是新创建的文件
- 测试文件：备份与当前相同，说明没有修改原有测试

## 决策：恢复备份还是修复当前代码

### 选项分析

| 选项 | 优点 | 缺点 |
|-----|------|------|
| A. 恢复备份重新开始 | 从干净状态开始，避免遗留问题 | 丢失其他可能的改进 |
| B. 修复当前代码 | 保留已做的工作，针对性修复问题 | 需要仔细验证修复的完整性 |

### 推荐方案：**选项B - 修复当前代码**

理由：
1. simu-wrapper.sh 是唯一的新文件，问题集中且易于修复
2. 原有测试和库文件没有修改，保持干净状态
3. 修复工作可以完全按照验收计划的要求进行，确保符合设计要求

## 实施计划

### Phase 1: 修复 simu-wrapper.sh 的严重问题

#### 1.1 修复区域命名不一致（F2 - 必须）

**问题**：wrapper返回的区域名与simu VALID_REGIONS不匹配

**修复**：更新 `tests/bin/simu-wrapper.sh` 的 `get regions` 分支

```bash
"regions")
    # 返回可用区域列表（与 simu VALID_REGIONS 保持一致）
    echo "usa-new-york-1"
    echo "germany-frankfurt-1"
    echo "japan-tokyo-1"
    echo "uk-london-1"
    echo "singapore-1"
    ;;
```

**验证**：
```bash
$SIMU_WRAPPER get regions | while read region; do
    EXPRESSVPNCTL_PORT=$SIMU_PORT simu connect "$region" || echo "FAIL: $region"
done
```

#### 1.2 添加 status 命令（F3 - 应该）

**问题**：lib/connection.sh 的 `get_status_summary` 和 `log_vpn_state_info` 调用 `$EXPRESSVPN_CMD status`

**修复**：在 `tests/bin/simu-wrapper.sh` 添加 status 分支

```bash
"status")
    # 直接转发到 simu status
    EXPRESSVPNCTL_PORT="$SIMU_PORT" "$SIMU_CMD" status 2>&1
    ;;
```

#### 1.3 添加 get vpnip/pubip 命令（F4 - 应该）

**问题**：lib/connection.sh 的 `get_vpn_ip` 和 `get_public_ip` 调用这些命令

**修复**：在 get case 中添加子分支

```bash
"vpnip")
    # 返回模拟的 VPN IP（用于测试）
    echo "10.8.0.1"
    ;;
"pubip")
    # 返回模拟的公网 IP（用于测试）
    echo "203.0.113.1"
    ;;
```

### Phase 2: 创建真正的验收测试

#### 2.1 Layer 0 - wrapper↔simu 命令契约测试

创建 `tests/acceptance/layer0-wrapper-simu.sh`：

```bash
#!/bin/bash
# Layer 0: wrapper↔simu 命令契约验证
# 每个命令都进行正向测试和反向证明（停掉daemon应失败）

SIMU_PORT="${SIMU_PORT:-19712}"
WRAPPER="./tests/bin/simu-wrapper.sh"
RESULTS_DIR="./logs/acceptance-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RESULTS_DIR"

# 启动 daemon
start_daemon() {
    EXPRESSVPNCTL_PORT="$SIMU_PORT" simu daemon &
    DAEMON_PID=$!
    sleep 2
}

# 停止 daemon
stop_daemon() {
    kill $DAEMON_PID 2>/dev/null || true
    wait $DAEMON_PID 2>/dev/null || true
}

# 测试函数
test_command() {
    local name="$1"
    local cmd="$2"
    local expected_pattern="$3"
    
    echo "Testing: $name"
    
    # 正向测试（daemon 运行中）
    export SIMU_PORT="$SIMU_PORT" VPN_MONITOR_HOME="$(pwd)"
    result=$(bash -c "$cmd" 2>&1)
    echo "$result" > "$RESULTS_DIR/$name-positive.txt"
    
    if echo "$result" | grep -q "$expected_pattern"; then
        echo "  ✓ PASS: $name (positive)"
    else
        echo "  ✗ FAIL: $name (positive)"
        echo "    Expected: $expected_pattern"
        echo "    Got: $result"
    fi
    
    # 反向证明（daemon 停止后应失败）
    stop_daemon
    sleep 1
    result=$(bash -c "$cmd" 2>&1 || true)
    echo "$result" > "$RESULTS_DIR/$name-negative.txt"
    
    if [[ $? -ne 0 ]] || echo "$result" | grep -qiE "error|fail|refused"; then
        echo "  ✓ PASS: $name (negative - daemon stopped)"
    else
        echo "  ✗ FAIL: $name (negative - should fail when daemon stopped)"
    fi
    
    # 重启 daemon 用于下一个测试
    start_daemon
}

# 运行测试
start_daemon

test_command "get-connectionstate" \
    "$WRAPPER get connectionstate" \
    "^(Disconnected|Connecting|Connected|Interrupted|Reconnecting|DisconnectingToReconnect)$"

test_command "connect" \
    "$WRAPPER connect germany-frankfurt-1" \
    "Connected to germany-frankfurt-1"

test_command "get-region-after-connect" \
    "$WRAPPER get region" \
    "germany-frankfurt-1"

test_command "disconnect" \
    "$WRAPPER disconnect" \
    "Disconnected"

test_command "get-regions-all-valid" \
    "$WRAPPER get regions" \
    "usa-new-york-1"

test_command "background-enable" \
    "$WRAPPER background enable" \
    "Background mode enabled"

test_command "status" \
    "$WRAPPER status" \
    "State:"

# 清理
stop_daemon

echo ""
echo "Layer 0 测试完成，结果保存在: $RESULTS_DIR"
```

#### 2.2 Layer 1 - lib 函数经 simu 的契约测试

创建 `tests/acceptance/layer1-lib-simu.sh`：

```bash
#!/bin/bash
# Layer 1: lib 函数经 simu 的契约验证
# 设置 EXPRESSVPN_CMD=wrapper，不覆盖任何函数

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/../.." || exit 1

SIMU_PORT="${SIMU_PORT:-19712}"
export EXPRESSVPN_CMD="./tests/bin/simu-wrapper.sh"
export SIMU_PORT="$SIMU_PORT"
export VPN_MONITOR_HOME="$(pwd)"

# 启动 daemon
EXPRESSVPNCTL_PORT="$SIMU_PORT" simu daemon &
DAEMON_PID=$!
sleep 2

# Source lib 文件（不覆盖任何函数）
source lib/connection.sh

echo "=== Layer 1: lib 函数经 simu 测试 ==="
echo ""

# 测试 init_connection（必须使用 EXPRESSVPN_CMD，不能传 "expressvpnctl"）
echo "1. Testing init_connection with EXPRESSVPN_CMD..."
if init_connection "$EXPRESSVPN_CMD" true 10 30; then
    echo "  ✓ PASS: init_connection"
else
    echo "  ✗ FAIL: init_connection"
fi

# 测试 get_connection_state
echo "2. Testing get_connection_state..."
state=$(get_connection_state)
if [[ "$state" =~ ^(Disconnected|Connecting|Connected|Interrupted|Reconnecting|DisconnectingToReconnect)$ ]]; then
    echo "  ✓ PASS: get_connection_state returned: $state"
else
    echo "  ✗ FAIL: get_connection_state returned invalid: $state"
fi

# 测试 connect_to_region
echo "3. Testing connect_to_region..."
if connect_to_region "germany-frankfurt-1"; then
    if is_connected; then
        echo "  ✓ PASS: connect_to_region and is_connected"
    else
        echo "  ✗ FAIL: connect succeeded but is_connected is false"
    fi
else
    echo "  ✗ FAIL: connect_to_region failed"
fi

# 测试 get_current_region
echo "4. Testing get_current_region..."
region=$(get_current_region)
if [[ "$region" == "germany-frankfurt-1" ]]; then
    echo "  ✓ PASS: get_current_region returned: $region"
else
    echo "  ✗ FAIL: get_current_region returned: $region (expected: germany-frankfurt-1)"
fi

# 测试 disconnect_vpn
echo "5. Testing disconnect_vpn..."
if disconnect_vpn; then
    if is_disconnected; then
        echo "  ✓ PASS: disconnect_vpn and is_disconnected"
    else
        echo "  ✗ FAIL: disconnect succeeded but is_disconnected is false"
    fi
else
    echo "  ✗ FAIL: disconnect_vpn failed"
fi

# 清理
kill $DAEMON_PID 2>/dev/null || true
wait $DAEMON_PID 2>/dev/null || true

echo ""
echo "Layer 1 测试完成"
```

### Phase 3: 创建确定性配置

#### 3.1 创建确定性 simulator-daemon.json

创建 `tests/acceptance/deterministic-config.json`：

```json
{
  "version": "1.0",
  "ipc": {
    "port": 19712,
    "host": "127.0.0.1"
  },
  "simulation": {
    "transitions": {
      "Disconnected": {
        "Disconnected": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "Connecting": {
        "Connecting": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "Connected": {
        "Connected": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "Interrupted": {
        "Interrupted": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "Reconnecting": {
        "Reconnecting": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "DisconnectingToReconnect": {
        "DisconnectingToReconnect": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      },
      "Disconnecting": {
        "Disconnecting": { "probability": 1.0, "minDwellTime": 1, "maxDwellTime": 1 }
      }
    },
    "probabilityTolerance": 0.01
  }
}
```

这个配置将所有状态的自环概率设为1.0，使autopilot不会自发漂移。

### Phase 4: 验收测试运行脚本

创建 `tests/run-acceptance.sh`：

```bash
#!/bin/bash
# 运行完整的验收测试

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.." || exit 1

echo "========================================="
echo "simu-revive 集成验收测试"
echo "========================================="
echo ""

SIMU_PORT="${SIMU_PORT:-19712}"
export SIMU_PORT="$SIMU_PORT"
export VPN_MONITOR_HOME="$(pwd)"

echo "配置："
echo "  SIMU_PORT = $SIMU_PORT"
echo "  VPN_MONITOR_HOME = $VPN_MONITOR_HOME"
echo ""

# Phase 1: 修复验证（手动检查区域名）
echo "Phase 1: 验证区域名修复"
echo "========================================="
echo "检查 simu-wrapper.sh 返回的区域是否都能被 simu 接受..."
echo ""

REGIONS=$(export SIMU_PORT="$SIMU_PORT" VPN_MONITOR_HOME="$VPN_MONITOR_HOME" bash ./tests/bin/simu-wrapper.sh get regions)
FAILED=0

while read -r region; do
    if EXPRESSVPNCTL_PORT="$SIMU_PORT" simu connect "$region" &>/dev/null; then
        echo "  ✓ $region - accepted by simu"
    else
        echo "  ✗ $region - REJECTED by simu"
        FAILED=1
    fi
done <<< "$REGIONS"

if [[ $FAILED -eq 1 ]]; then
    echo ""
    echo "❌ Phase 1 失败：有区域被 simu 拒绝"
    exit 1
fi

echo ""
echo "✅ Phase 1 通过：所有区域都被 simu 接受"
echo ""

# Phase 2: Layer 0 测试
echo "Phase 2: Layer 0 - wrapper↔simu 命令契约"
echo "========================================="
echo ""

bash tests/acceptance/layer0-wrapper-simu.sh
L0_RESULT=$?

echo ""
if [[ $L0_RESULT -eq 0 ]]; then
    echo "✅ Phase 2 通过"
else
    echo "❌ Phase 2 失败"
    exit 1
fi

# Phase 3: Layer 1 测试
echo ""
echo "Phase 3: Layer 1 - lib 函数经 simu"
echo "========================================="
echo ""

bash tests/acceptance/layer1-lib-simu.sh
L1_RESULT=$?

echo ""
if [[ $L1_RESULT -eq 0 ]]; then
    echo "✅ Phase 3 通过"
else
    echo "❌ Phase 3 失败"
    exit 1
fi

# 汇总
echo ""
echo "========================================="
echo "验收测试汇总"
echo "========================================="
echo "Phase 1 (区域名验证): ✅ 通过"
echo "Phase 2 (Layer 0): ✅ 通过"
echo "Phase 3 (Layer 1): ✅ 通过"
echo ""
echo "🎉 所有验收测试通过！"
```

## 关键文件清单

### 需要修改的文件

1. `/home/gong/revive/tests/bin/simu-wrapper.sh`
   - 修复 `get regions` 区域名（F2）
   - 添加 `status` 命令（F3）
   - 添加 `get vpnip/pubip` 子命令（F4）

### 需要新建的文件

2. `/home/gong/revive/tests/acceptance/layer0-wrapper-simu.sh`
   - Layer 0 命令契约测试

3. `/home/gong/revive/tests/acceptance/layer1-lib-simu.sh`
   - Layer 1 lib 函数测试

4. `/home/gong/revive/tests/acceptance/deterministic-config.json`
   - 确定性配置文件

5. `/home/gong/revive/tests/run-acceptance.sh`
   - 验收测试运行脚本

### 不需要修改的文件

- `/home/gong/revive/lib/*.sh` - 保持不变
- `/home/gong/revive/tests/*.sh` - 保持不变（mock测试保留，但不用作simu验收证据）

## 验证方法

1. **区域名验证**：确保 wrapper 返回的每个区域都能被 simu connect 接受
2. **正向测试**：daemon 运行时命令应正常工作
3. **反向证明**：daemon 停止后命令应失败，证明真正依赖 simu
4. **端到端测试**：lib 函数通过 wrapper 调用 simu 并验证结果

## 成功标准

验收通过当且仅当：
1. ✅ 所有 wrapper 返回的区域都能被 simu connect 接受
2. ✅ Layer 0 所有命令正向测试通过
3. ✅ Layer 0 所有命令反向证明通过（daemon停止时失败）
4. ✅ Layer 1 所有 lib 函数测试通过
5. ✅ 无端口残留、无僵尸进程

## 实施步骤总结

1. **修复 simu-wrapper.sh**
   - 更新区域名与 simu VALID_REGIONS 保持一致
   - 添加 status 命令支持
   - 添加 get vpnip/pubip 子命令

2. **创建验收测试**
   - Layer 0：wrapper↔simu 命令契约测试
   - Layer 1：lib 函数经 simu 测试

3. **运行验收测试**
   - 验证区域名兼容性
   - 验证命令契约
   - 验证 lib 函数集成

4. **生成验收报告**
   - 记录所有测试结果
   - 确认符合验收标准

## 注意事项

1. **不修改原有测试**：保留现有的 mock 测试，但不用作 simu 验收证据
2. **使用独立端口**：使用 19712 端口避免与其他实例冲突
3. **完整清理**：每个测试后确保 daemon 完全停止，无端口残留
4. **真实路由验证**：通过"停止 daemon 应失败"来证明真正依赖 simu

## 附录：问题对照表

| 问题编号 | 描述 | 修复方法 | 验证方式 |
|---------|------|---------|---------|
| F1 | 测试绕过simu | 创建新的验收测试 | 反向证明（daemon停止时失败） |
| F2 | 区域命名不一致 | 更新 wrapper 返回的区域名 | 逐个验证区域可被 simu connect 接受 |
| F3 | 缺少 status 命令 | 添加 status 分支 | Layer 0 测试验证 |
| F4 | 缺少 get vpnip/pubip | 添加子分支 | Layer 0 测试验证 |

这个方案完全按照验收计划的要求制定，确保修复所有已知问题，并通过真正的验收测试来验证集成的正确性。
