#!/bin/bash
# Bấm đúp để mở PURE Auto eContract.
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

say "=== PURE Auto eContract – Đang mở ==="
ensure_docker

if ! docker image inspect "$IMAGE:latest" >/dev/null 2>&1; then
  say "Lần đầu chạy: đang tải app về (khoảng 1–3 phút)…"
  pull_image || fail "Không tải được app. Kiểm tra mạng Internet rồi thử lại."
  ok "Đã tải app"
elif auto_update_enabled && update_check_due; then
  say "Đang kiểm tra bản mới (tự cập nhật đang bật)…"
  if pull_image; then ok "Đã kiểm tra cập nhật"; else say "⚠ Không kiểm tra được cập nhật (mất mạng?) – dùng bản hiện tại."; fi
fi

port_busy_by_other && fail "Cổng 3000 đang bị chương trình khác dùng. Tắt chương trình đó (hoặc khởi động lại máy) rồi thử lại."

interrupted=0
recover_interrupted_update && interrupted=1

docker compose up -d app >/dev/null 2>&1 || fail "Không khởi động được app. Bấm đúp “Tắt PURE eContract” rồi mở lại."
say "Đang khởi động app…"
if ! wait_healthy; then
  { [ "$interrupted" = 1 ] && rollback_to_previous && ok "Đã quay về bản trước"; } ||
    fail "App chưa phản hồi. Bấm đúp “Tắt PURE eContract” rồi mở lại."
fi
start_updater
ok "App đã chạy – phiên bản $(current_version)"
open_url "$APP_URL"
finish "Đã mở trình duyệt tại $APP_URL. Làm xong nhớ bấm đúp “Tắt PURE eContract”."
