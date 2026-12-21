#!/bin/bash
# Bấm đúp để tắt hẳn PURE Auto eContract và Docker Desktop (không còn gì chạy ngầm).
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

say "=== PURE Auto eContract – Đang tắt ==="
if docker_ready; then
  docker compose down >/dev/null 2>&1 && ok "Đã tắt app"
else
  ok "App không chạy"
fi
osascript -e 'quit app "Docker"' >/dev/null 2>&1
ok "Đã thoát Docker Desktop"
finish "Đã tắt hẳn. Không còn chương trình nào của app chạy trên máy."
