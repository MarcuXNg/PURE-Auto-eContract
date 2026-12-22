# One-click update helper for PURE Auto eContract (see docs/superpowers/specs/2026-12-21-in-app-update-design.md).
# Built locally by `docker compose up --build updater`; not published. docker:cli ships docker + docker compose.
FROM docker:28-cli
RUN apk add --no-cache git su-exec
# The script lives in the mounted repo (/project) so a `git pull` brings the new version.
ENTRYPOINT ["sh", "/project/updater/run.sh"]
