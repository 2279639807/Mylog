#!/usr/bin/env bash
# 同时启动 api 和 web（macOS / Linux / Git Bash）
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
( cd "$DIR/api" && npm run dev ) &
API_PID=$!
( cd "$DIR/web" && npm run dev ) &
WEB_PID=$!

trap 'kill $API_PID $WEB_PID 2>/dev/null' INT TERM EXIT
wait
