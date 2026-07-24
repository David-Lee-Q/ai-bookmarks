#!/bin/bash
# stop.sh - 停止 AI云书签 服务

PORT=8000
PID=$(ss -tlnp "sport = :$PORT" | awk 'NR>1 {print $NF}' | sed -n 's/.*pid=\([0-9]*\).*/\1/p')

if [ -z "$PID" ]; then
  echo "服务未运行 (端口 $PORT 无监听)"
  exit 0
fi

echo "正在停止服务 (PID: $PID)..."
kill $PID

# 等待进程退出
for i in $(seq 1 10); do
  if ! kill -0 $PID 2>/dev/null; then
    echo "服务已停止"
    exit 0
  fi
  sleep 0.5
done

# 强制终止
echo "进程未响应，强制终止..."
kill -9 $PID
exit 0
