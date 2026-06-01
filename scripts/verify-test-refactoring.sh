#!/bin/bash

# 测试套件重构验证脚本

echo "======================================"
echo "测试套件重构验证"
echo "======================================"
echo ""

echo "1. 检查测试文件行数..."
echo ""

# 查找所有超过1000行的测试文件
echo "超过1000行的测试文件:"
find /home/gong/simu/src -name "*.test.ts" -exec wc -l {} \; | awk '$1 > 1000 {print $2 " " $1}' | grep -v "^$"

if [ $? -eq 0 ]; then
    echo ""
    echo "❌ 发现超过1000行的测试文件"
    exit 1
else
    echo "✅ 所有测试文件都在1000行以内"
fi

echo ""
echo "2. 统计测试文件数量..."
echo ""

total_files=$(find /home/gong/simu/src -name "*.test.ts" | wc -l)
echo "总测试文件数: $total_files"

if [ $total_files -lt 12 ]; then
    echo "❌ 测试文件数量不足（期望至少12个）"
    exit 1
else
    echo "✅ 测试文件数量充足"
fi

echo ""
echo "3. 检查新测试文件结构..."
echo ""

# 检查state-machine目录
state_machine_files=$(find /home/gong/simu/src/state-machine -name "*.test.ts" | wc -l)
echo "state-machine目录测试文件: $state_machine_files"

if [ $state_machine_files -lt 10 ]; then
    echo "❌ state-machine目录测试文件不足（期望至少10个）"
    exit 1
else
    echo "✅ state-machine目录测试文件充足"
fi

# 检查config目录
config_files=$(find /home/gong/simu/src/config -name "*.test.ts" | wc -l)
echo "config目录测试文件: $config_files"

if [ $config_files -lt 2 ]; then
    echo "❌ config目录测试文件不足（期望至少2个）"
    exit 1
else
    echo "✅ config目录测试文件充足"
fi

echo ""
echo "======================================"
echo "验证完成！"
echo "======================================"
