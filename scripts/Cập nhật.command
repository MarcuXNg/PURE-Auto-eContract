#!/bin/bash
# Bấm đúp để cập nhật PURE Auto eContract lên bản mới nhất.
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

say "=== PURE Auto eContract – Cập nhật ==="
before=$(current_version)

if command -v git >/dev/null 2>&1 && [ -d "$REPO_DIR/.git" ]; then
  if git -C "$REPO_DIR" pull --ff-only --quiet; then
    ok "Đã cập nhật các file bấm đúp"
  else
    say "⚠ Không cập nhật được các file bấm đúp (vẫn tiếp tục cập nhật app)."
  fi
fi

ensure_docker
say "Đang tải bản mới…"
pull_image || fail "Không tải được bản mới. Kiểm tra mạng Internet rồi thử lại."
after=$(current_version)

docker compose build updater >/dev/null 2>&1 || say "⚠ Chưa chuẩn bị được nút “Cập nhật ngay” (vẫn dùng lối tắt này được)."

if docker ps --filter name=pure-auto-econtract --format '{{.Names}}' | grep -qx pure-auto-econtract; then
  docker compose up -d app >/dev/null 2>&1 && wait_healthy && ok "Đã khởi động lại app"
  start_updater
fi

if [ "$before" = "$after" ]; then
  finish "Bạn đang dùng bản mới nhất ($after)."
else
  finish "Đã cập nhật: $before → $after"
fi
