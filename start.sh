#!/bin/bash
# start.sh - 启动 AI Cloud Bookmarks 后端服务 (端口 3001)
#           已启动则直接返回 0，未启动则后台启动后返回 0
set -e

PORT=3001
WORKSPACE="$(cd "$(dirname "$0")" && pwd)"

# 检查是否已启动
if curl -s -o /dev/null -w '' "http://localhost:${PORT}/api/health" 2>/dev/null; then
    echo "[start] 服务已在运行 (端口 ${PORT})"
    exit 0
fi

echo "[start] 服务未运行，正在启动..."

# 确保数据目录存在
mkdir -p "${WORKSPACE}/data"

# 设置环境变量 (先 export 再 nohup，避免被 nohup 误当成命令)
export DB_PATH="${DB_PATH:-${WORKSPACE}/data/aibm.db}"
export JWT_SECRET="${JWT_SECRET:-aibm-dev-secret-change-in-production}"
export STATIC_DIR="${STATIC_DIR:-${WORKSPACE}}"

# 后台启动 (不设超时)
cd "${WORKSPACE}"
nohup python3 backend/main.py > /tmp/aibm-backend.log 2>&1 &

# 等待服务就绪 (最多等 10 秒)
for i in $(seq 1 100); do
    if curl -s -o /dev/null -w '' "http://localhost:${PORT}/api/health" 2>/dev/null; then
        echo "[start] 服务启动成功 (端口 ${PORT})"
        exit 0
    fi
    sleep 0.1
done

echo "[start] 启动超时，请检查日志: /tmp/aibm-backend.log"
exit 1
