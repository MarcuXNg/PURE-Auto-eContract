#!/bin/sh
# PURE Auto eContract – update helper ("trợ lý cập nhật").
#
# It does exactly ONE thing, and takes no parameters from the app:
#   git pull this folder → pull the app image → restart the app → roll back if the new app does not start.
# The app asks for it by dropping a file in data/.updater/ (mounted here as /mailbox); this container
# opens no port, so a web page in the browser cannot reach it. Only this container can talk to Docker.
set -u

SRC=/project/updater/run.sh
# Run from a private copy: `git pull` may rewrite run.sh while it is executing.
if [ "${PURE_UPDATER_COPY:-}" != 1 ]; then
  cp "$SRC" /tmp/run.sh && PURE_UPDATER_COPY=1 exec sh /tmp/run.sh
  exit 1
fi

MB=/mailbox
trap 'exit 0' TERM INT
chmod 0777 "$MB" 2>/dev/null || true

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }
clean() { tr -cd 'A-Za-z0-9.+_-' | cut -c1-40; }

# Write a file atomically (readable by the app, which runs as another user).
put() { printf '%s' "$2" > "$MB/.$1.tmp" && chmod 0644 "$MB/.$1.tmp" && mv -f "$MB/.$1.tmp" "$MB/$1"; }

REQ_ID=""
status() { # state message [from] [to]
  put status.json "{\"state\":\"$1\",\"message\":\"$2\",\"from\":\"${3:-}\",\"to\":\"${4:-}\",\"id\":\"$REQ_ID\",\"at\":$(date +%s)}"
  log "$1: $2"
}

SELF=$(hostname)
label() { docker inspect -f "{{index .Config.Labels \"$1\"}}" "$SELF" 2>/dev/null; }
PROJECT=$(label com.docker.compose.project)
# Path of this folder on the real machine: compose must resolve ./data there, not inside this container
# (otherwise the app would get an empty data folder = lost history).
HOSTDIR=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/project"}}{{.Source}}{{end}}{{end}}' "$SELF" 2>/dev/null)
FARGS=""
OLDIFS=$IFS; IFS=,
for f in $(label com.docker.compose.project.config_files); do
  case "$f" in "$HOSTDIR"/*) FARGS="$FARGS -f /project/${f#"$HOSTDIR"/}" ;; esac
done
IFS=$OLDIFS
[ -n "$FARGS" ] || FARGS="-f /project/docker-compose.yml"

if [ -z "$PROJECT" ] || [ -z "$HOSTDIR" ]; then
  log "cannot read own compose labels/mounts – not started by docker compose?"
  exit 1
fi

# $FARGS is intentionally unquoted: "-f /project/<file>" pairs, repo-relative names without spaces.
# shellcheck disable=SC2086
dc() { docker compose -p "$PROJECT" --project-directory "$HOSTDIR" $FARGS "$@"; }

app_cid() { dc ps -aq app 2>/dev/null | head -n1; }
version_of() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$1" 2>/dev/null | clean; }

# 0 = running & healthy, 1 = stopped / failed, 2 = gave up waiting
wait_app() {
  i=0
  while [ $i -lt 45 ]; do
    cid=$(app_cid)
    st=$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$cid" 2>/dev/null)
    case "$st" in
      "running healthy") return 0 ;;
      exited* | dead* | "running unhealthy") return 1 ;;
    esac
    i=$((i + 1))
    sleep 2
  done
  return 2
}

run_update() {
  status pulling "Đang tải bản mới…"
  cid=$(app_cid)
  img=$(docker inspect -f '{{.Config.Image}}' "$cid" 2>/dev/null)
  [ -n "$img" ] || img=$(dc config --images 2>/dev/null | grep -v updater | head -n1)
  old_id=$(docker inspect -f '{{.Image}}' "$cid" 2>/dev/null)
  from=$(version_of "$img")
  base=${img%:*}

  note=""
  if [ -d /project/.git ]; then
    owner=$(stat -c %u:%g /project)
    head_before=$(su-exec "$owner" git -C /project rev-parse HEAD 2>/dev/null)
    if su-exec "$owner" git -C /project pull --ff-only --quiet; then
      log "git pull ok"
    else
      note=" (chưa cập nhật được các file lối tắt – lần sau dùng lối tắt “Cập nhật”)"
    fi
    head_after=$(su-exec "$owner" git -C /project rev-parse HEAD 2>/dev/null)
  else
    head_before=x head_after=x
  fi

  [ -n "$old_id" ] && docker tag "$old_id" "$base:previous" 2>/dev/null
  if ! dc pull --quiet app; then
    status failed "Không tải được bản mới – kiểm tra mạng Internet rồi thử lại." "$from"
    return
  fi
  new_id=$(docker image inspect -f '{{.Id}}' "$img" 2>/dev/null)
  to=$(version_of "$img")
  if [ "$new_id" = "$old_id" ] && [ "$head_before" = "$head_after" ]; then
    status done "Bạn đang dùng bản mới nhất (v$from).$note" "$from" "$to"
    return
  fi

  status restarting "Đang khởi động lại app…" "$from" "$to"
  if dc up -d --no-deps app && wait_app; then
    status done "Đã cập nhật: v$from → v$to.$note" "$from" "$to"
    return
  fi

  log "new app did not start – rolling back"
  if [ -n "$old_id" ] && docker tag "$base:previous" "$img" && dc up -d --no-deps app && wait_app; then
    status rolled-back "Bản mới v$to không chạy được – đã quay về bản cũ v$from." "$from" "$to"
  else
    status failed "Bản mới v$to không chạy được và không quay về bản cũ được. Dùng lối tắt “Tắt” rồi “Mở”." "$from" "$to"
  fi
}

log "ready (project=$PROJECT)"
while :; do
  put alive "$(date +%s)"
  if [ -f "$MB/request" ]; then
    REQ_ID=$(clean < "$MB/request")
    rm -f "$MB/request"
    run_update
    # Start again from the (maybe updated) script in the repo.
    PURE_UPDATER_COPY=0 exec sh "$SRC"
  fi
  sleep 2
done
