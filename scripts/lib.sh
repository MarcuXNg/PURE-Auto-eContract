#!/bin/bash
# Shared helpers for the launch scripts. Works on macOS (Docker Desktop) and Linux (Docker Engine or Docker Desktop).
set -u

OS="$(uname -s)"   # Darwin | Linux
is_mac() { [ "$OS" = "Darwin" ]; }

APP_URL="http://localhost:3000"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$REPO_DIR/data"
SETTINGS_FILE="$DATA_DIR/settings.json"
LAST_CHECK_FILE="$DATA_DIR/.last-update-check"
cd "$REPO_DIR" || exit 1
mkdir -p "$DATA_DIR"
# Mailbox between the app (runs as another user) and the update helper (root without extra rights):
# both must be able to write here. It only ever carries "please update to the official version".
UPDATER_DIR="$DATA_DIR/.updater"
mkdir -p "$UPDATER_DIR" && chmod 0777 "$UPDATER_DIR" 2>/dev/null
IMAGE="ghcr.io/marcuxng/pure-auto-econtract"

say()  { printf '%s\n' "$*"; }
ok()   { printf '✓ %s\n' "$*"; }
fail() {
  printf '\n⛔ %s\n\n' "$*"
  read -r -p "Bấm Enter để đóng cửa sổ này…" _ || true
  exit 1
}
finish() {
  printf '\n%s\n\nCó thể đóng cửa sổ này.\n' "${1:-Xong!}"
  exit 0
}

docker_ready() { docker info >/dev/null 2>&1; }

has_docker_desktop_linux() { systemctl --user list-unit-files docker-desktop.service >/dev/null 2>&1 &&
  systemctl --user list-unit-files docker-desktop.service | grep -q docker-desktop; }

ensure_docker() {
  command -v docker >/dev/null 2>&1 || fail "Chưa cài Docker. Xem hướng dẫn cài đặt trong README."
  if docker_ready; then return 0; fi
  if is_mac; then
    say "Đang bật Docker Desktop… (lần đầu có thể mất 1 phút)"
    open -a Docker || fail "Không mở được Docker Desktop. Mở thủ công trong Applications rồi thử lại."
  elif has_docker_desktop_linux; then
    say "Đang bật Docker Desktop…"
    systemctl --user start docker-desktop || fail "Không bật được Docker Desktop. Mở Docker Desktop thủ công rồi thử lại."
  else
    # Docker Engine: a system service. Explain permission problems clearly.
    if docker info 2>&1 | grep -qi "permission denied"; then
      fail "Tài khoản này chưa được dùng Docker. Chạy: sudo usermod -aG docker \$USER  rồi đăng xuất, đăng nhập lại."
    fi
    say "Docker chưa chạy – cần mật khẩu máy để bật:"
    sudo systemctl start docker || fail "Không bật được Docker. Chạy: sudo systemctl start docker"
  fi
  for _ in $(seq 1 45); do
    docker_ready && { ok "Docker đã sẵn sàng"; return 0; }
    sleep 2
  done
  fail "Docker chưa bật được sau 90 giây. Mở Docker (Desktop) thủ công, chờ nó chạy xong rồi thử lại."
}

# Stop Docker so nothing keeps running in the background (as the app promises).
stop_docker() {
  if is_mac; then
    osascript -e 'quit app "Docker"' >/dev/null 2>&1 && ok "Đã thoát Docker Desktop"
  elif has_docker_desktop_linux; then
    systemctl --user stop docker-desktop >/dev/null 2>&1 && ok "Đã tắt Docker Desktop"
  else
    say "ℹ Docker Engine trên Linux là dịch vụ của hệ thống; app đã tắt. Muốn tắt hẳn Docker: sudo systemctl stop docker docker.socket"
  fi
}

open_url() {
  if is_mac; then open "$1"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 &
  else say "Mở trình duyệt và vào: $1"
  fi
}

auto_update_enabled() {
  [ -f "$SETTINGS_FILE" ] && grep -Eq '"autoUpdate"[[:space:]]*:[[:space:]]*true' "$SETTINGS_FILE"
}

# true when the last check is older than 24h (or never happened)
update_check_due() {
  local last now
  last=$(cat "$LAST_CHECK_FILE" 2>/dev/null || echo 0)
  now=$(date +%s)
  [ $((now - last)) -ge 86400 ]
}

current_version() {
  docker image inspect "$IMAGE:latest" \
    --format '{{ index .Config.Labels "org.opencontainers.image.version" }}' 2>/dev/null || echo "?"
}

pull_image() {
  if docker compose pull --quiet app; then
    date +%s > "$LAST_CHECK_FILE"
    return 0
  fi
  return 1
}

port_busy_by_other() {
  # Port 3000 used by something that is not our container?
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1 || return 1
  elif command -v ss >/dev/null 2>&1; then
    ss -ltnH 'sport = :3000' 2>/dev/null | grep -q . || return 1
  else
    return 1
  fi
  docker ps --filter name=pure-auto-econtract --format '{{.Names}}' | grep -q pure-auto-econtract && return 1
  return 0
}

wait_healthy() {
  for _ in $(seq 1 30); do
    curl -fs "$APP_URL/health" >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

# Start the "Cập nhật ngay" helper. Never blocks the app: without it, the Desktop shortcuts still work.
start_updater() {
  docker compose up -d --build updater >/dev/null 2>&1 ||
    say "⚠ Chưa bật được nút “Cập nhật ngay” trong app – vẫn cập nhật được bằng lối tắt “Cập nhật”."
}

# An in-app update that was cut off (app closed / Docker quit mid-way) is marked as failed.
# Returns 0 when that happened, so the caller can fall back to the previous version if needed.
recover_interrupted_update() {
  local f="$UPDATER_DIR/status.json"
  [ -f "$f" ] && grep -Eq '"state":"(pulling|restarting)"' "$f" || return 1
  printf '{"state":"failed","message":"Lần cập nhật trước bị ngắt giữa chừng.","from":"","to":"","id":"","at":%s}' \
    "$(date +%s)" > "$f.tmp" && mv -f "$f.tmp" "$f"
  return 0
}

rollback_to_previous() {
  docker image inspect "$IMAGE:previous" >/dev/null 2>&1 || return 1
  say "Bản mới không chạy được – đang quay về bản trước…"
  docker tag "$IMAGE:previous" "$IMAGE:latest" && docker compose up -d app >/dev/null 2>&1 && wait_healthy
}
