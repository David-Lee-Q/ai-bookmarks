#!/bin/bash
# daemon.sh - AI Cloud Bookmarks 守护进程
#             监控端口 3001 的服务，宕机自动重启
set -e

PORT=3001
WORKSPACE="$(cd "$(dirname "$0")" && pwd)"
PIDFILE="${WORKSPACE}/.daemon.pid"
LOGFILE="/tmp/aibm-daemon.log"
CHECK_INTERVAL=5

log() {
    echo "[daemon $(date '+%m-%d %H:%M:%S')] $*" | tee -a "$LOGFILE"
}

# 检查守护进程是否已在运行
check_daemon_running() {
    if [ -f "$PIDFILE" ]; then
        local dp=$(cat "$PIDFILE")
        if kill -0 "$dp" 2>/dev/null; then
            return 0
        fi
        rm -f "$PIDFILE"
    fi
    return 1
}

start_daemon() {
    if check_daemon_running; then
        log "守护进程已在运行 (PID=$(cat $PIDFILE))"
        return 0
    fi

    log "启动守护进程..."

    # 后台启动守护循环 (不设超时)
    nohup bash -c '
        PORT='"${PORT}"'
        WORKSPACE='"${WORKSPACE}"'
        PIDFILE='"${PIDFILE}"'
        LOGFILE='"${LOGFILE}"'
        CHECK_INTERVAL='"${CHECK_INTERVAL}"'

        log() { echo "[daemon $(date +%m-%d\ %H:%M:%S)] $*" >> "$LOGFILE"; }

        log "守护进程已启动 (PID=$$)"

        while true; do
            sleep "$CHECK_INTERVAL"

            if ! curl -s -o /dev/null -w "" "http://localhost:${PORT}/api/health" 2>/dev/null; then
                log "服务无响应，执行重启..."

                spid=$(ss -tlnp "sport = :${PORT}" | awk '\''NR>1 {print $NF}'\'' | sed -n '\''s/.*pid=\([0-9]*\).*/\1/p'\'')
                if [ -n "$spid" ]; then
                    kill "$spid" 2>/dev/null
                    sleep 0.5
                    if kill -0 "$spid" 2>/dev/null; then
                        kill -9 "$spid" 2>/dev/null
                    fi
                fi

                sleep 1
                if bash "${WORKSPACE}/start.sh" >> "$LOGFILE" 2>&1; then
                    log "重启成功"
                else
                    log "重启失败，${CHECK_INTERVAL}s 后重试"
                fi
            fi
        done
    ' > /dev/null 2>&1 &

    local dp=$!
    echo "$dp" > "$PIDFILE"

    sleep 0.5
    if kill -0 "$dp" 2>/dev/null; then
        log "守护进程启动成功 (PID=$dp, 检查间隔=${CHECK_INTERVAL}s)"
    else
        log "守护进程启动失败"
        rm -f "$PIDFILE"
        return 1
    fi
}

stop_daemon() {
    if [ -f "$PIDFILE" ]; then
        local dp=$(cat "$PIDFILE")
        if kill "$dp" 2>/dev/null; then
            log "守护进程已停止 (PID=$dp)"
        fi
        rm -f "$PIDFILE"
    else
        log "守护进程未在运行"
    fi
}

status_daemon() {
    local s="停止"
    if check_daemon_running; then
        s="运行中 (PID=$(cat $PIDFILE))"
    fi
    local h="停止"
    if curl -s -o /dev/null -w "" "http://localhost:${PORT}/api/health" 2>/dev/null; then
        h="运行中"
    fi
    echo "守护进程: ${s}  |  服务 (端口 ${PORT}): ${h}"
}

case "${1:-start}" in
    start)
        start_daemon
        # 也确保主服务在运行
        bash "${WORKSPACE}/start.sh"
        ;;
    stop)
        stop_daemon
        ;;
    status)
        status_daemon
        ;;
    restart)
        stop_daemon
        sleep 1
        start_daemon
        bash "${WORKSPACE}/start.sh"
        ;;
    *)
        echo "用法: $0 {start|stop|status|restart}"
        exit 1
        ;;
esac
