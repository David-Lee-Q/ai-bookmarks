#!/bin/bash
# stop.sh - 停止 AI Cloud Bookmarks 后端服务 (端口 3001) 及守护进程
set -e

PORT=3001
WORKSPACE="$(cd "$(dirname "$0")" && pwd)"

# 先停守护进程，避免自动拉起
if [ -f "${WORKSPACE}/.daemon.pid" ]; then
    DPID=$(cat "${WORKSPACE}/.daemon.pid")
    if kill -0 "$DPID" 2>/dev/null; then
        echo "[stop] 正在停止守护进程 (PID=$DPID)..."
        kill "$DPID" 2>/dev/null
    fi
    rm -f "${WORKSPACE}/.daemon.pid"
fi

echo "[stop] 正在查找端口 ${PORT} 的进程..."

PID=$(ss -tlnp "sport = :${PORT}" | awk 'NR>1 {print $NF}' | sed -n 's/.*pid=\([0-9]*\).*/\1/p')

if [ -z "$PID" ]; then
    echo "[stop] 端口 ${PORT} 没有运行的进程"
    exit 0
fi

echo "[stop] 发现进程 PID=${PID}，正在终止..."

kill "$PID"

for i in $(seq 1 30); do
    if ! kill -0 "$PID" 2>/dev/null; then
        echo "[stop] 进程已终止"
        exit 0
    fi
    sleep 0.1
done

echo "[stop] 进程未响应 SIGTERM，强制终止..."
kill -9 "$PID"
sleep 0.5
echo "[stop] 已强制终止"
