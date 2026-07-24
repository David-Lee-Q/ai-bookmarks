#!/bin/bash
# start.sh - 启动 AI云书签 服务

set -e
PORT=8000
WORKDIR="$(cd "$(dirname "$0")" && pwd)"

cd "$WORKDIR"

# 检查是否已启动
PID=$(ss -tlnp "sport = :$PORT" | awk 'NR>1 {print $NF}' | sed -n 's/.*pid=\([0-9]*\).*/\1/p')
if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
  echo "服务已在运行 (PID: $PID, 端口: $PORT)"
  exit 0
fi

# 启动服务
echo "正在启动服务..."
nohup python3 -m http.server $PORT -b 0.0.0.0 > /dev/null 2>&1 &
NEW_PID=$!

# 校验服务启动成功
for i in $(seq 1 20); do
  sleep 0.3
  if kill -0 "$NEW_PID" 2>/dev/null && ss -tlnp "sport = :$PORT" | grep -q "pid=$NEW_PID"; then
    echo "服务启动成功 (PID: $NEW_PID, 端口: $PORT)"
    exit 0
  fi
done

echo "服务启动失败"
exit 1
