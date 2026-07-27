#!/bin/bash
set -e

echo "[boot] Starting AI Cloud Bookmarks on port 3001..."
export DB_PATH="${DB_PATH:-/workspace/data/aibm.db}"
export JWT_SECRET="${JWT_SECRET:-aibm-dev-secret-change-in-production}"

python3 backend/main.py &
PID=$!

echo "[boot] Backend + Frontend on http://localhost:3001 (PIDs: $PID)"

trap "kill $PID 2>/dev/null; exit" INT TERM
wait
