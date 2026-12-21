#!/bin/bash
# Shared helpers for the double-click .command files. macOS only.
set -u

APP_URL="http://localhost:3000"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$REPO_DIR/data"
SETTINGS_FILE="$DATA_DIR/settings.json"
LAST_CHECK_FILE="$DATA_DIR/.last-update-check"
cd "$REPO_DIR" || exit 1
mkdir -p "$DATA_DIR"

say()  { printf '%s\n' "$*"; }
ok()   { printf '✓ %s\n' "$*"; }
fail() {
  printf '\n⛔ %s\n\n' "$*"
  read -r -p "Bấm Enter để đóng cửa sổ này…" _
  exit 1
}
finish() {
  printf '\n%s\n\nCó thể đóng cửa sổ này.\n' "${1:-Xong!}"
  exit 0
}

docker_ready() { docker info >/dev/null 2>&1; }

ensure_docker() {
  command -v docker >/dev/null 2>&1 || fail "Chưa cài Docker Desktop. Xem hướng dẫn cài đặt trong README."
  if docker_ready; then return 0; fi
  say "Đang bật Docker Desktop… (lần đầu có thể mất 1 phút)"
  open -a Docker || fail "Không mở được Docker Desktop. Mở thủ công trong Applications rồi thử lại."
  for _ in $(seq 1 45); do
    docker_ready && { ok "Docker đã sẵn sàng"; return 0; }
    sleep 2
  done
  fail "Docker chưa bật được sau 90 giây. Mở Docker Desktop, chờ biểu tượng cá voi đứng yên rồi thử lại."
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
  docker image inspect ghcr.io/marcuxng/pure-auto-econtract:latest \
    --format '{{ index .Config.Labels "org.opencontainers.image.version" }}' 2>/dev/null || echo "?"
}

pull_image() {
  if docker compose pull --quiet; then
    date +%s > "$LAST_CHECK_FILE"
    return 0
  fi
  return 1
}

port_busy_by_other() {
  # Port 3000 used by something that is not our container?
  lsof -nP -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1 || return 1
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
