#!/bin/zsh
cd "$(dirname "$0")"
PORT=4567

if lsof -iTCP:$PORT -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "找房地图服务已在运行，正在打开浏览器..."
  open "http://127.0.0.1:$PORT"
  exit 0
fi

echo "正在启动深圳专属极简找房地图 (http://127.0.0.1:$PORT) ..."
(sleep 1 && open "http://127.0.0.1:$PORT") &
node server.mjs
