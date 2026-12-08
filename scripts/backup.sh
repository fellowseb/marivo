#!/usr/bin/env bash
# Backup persistent Marivo data (issues #279, #282):
#   - PostgreSQL database (custom-format dump, restorable with pg_restore)
#   - Garage S3 data (meta + data), from a bind mount (dev) or a docker
#     volume (prealpha/prod)
#
# Usage: scripts/backup.sh [label]
# Output: ${BACKUP_ROOT}/<timestamp>[_<label>]/postgres.dump and garage.tar.gz
#
# Env:
#   PG_CONTAINER   postgres container name   (default marivo-postgres-1)
#   POSTGRES_USER  (default postgres)
#   POSTGRES_DB    (default marivo)
#   GARAGE_DIR     garage bind mount, relative to repo root (dev default:
#                  apps/api/dev/garage). Ignored when GARAGE_VOLUME is set.
#   GARAGE_VOLUME  docker volume holding garage meta+data (prealpha/prod);
#                  when set, GARAGE_DIR is ignored
#   BACKUP_ROOT    output root, relative to repo root (default backups/)
#   KEEP           if set to an integer, prune older backup dirs in
#                  BACKUP_ROOT, keeping the newest KEEP (used by the prealpha
#                  systemd timer: 28 regular + 10 pre-deploy)
#   LOCK_FILE      flock path (default /tmp/marivo-backup.lock) so cron and
#                  manual runs never overlap
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PG_CONTAINER="${PG_CONTAINER:-marivo-postgres-1}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-marivo}"
GARAGE_DIR="${GARAGE_DIR:-apps/api/dev/garage}"
case "$GARAGE_DIR" in /*) ;; *) GARAGE_DIR="$ROOT/$GARAGE_DIR" ;; esac
GARAGE_VOLUME="${GARAGE_VOLUME:-}"
BACKUP_ROOT="${BACKUP_ROOT:-backups}"
case "$BACKUP_ROOT" in /*) ;; *) BACKUP_ROOT="$ROOT/$BACKUP_ROOT" ;; esac
KEEP="${KEEP:-}"
LOCK_FILE="${LOCK_FILE:-/tmp/marivo-backup.lock}"

exec 9>"$LOCK_FILE"
flock -n 9 || { echo "error: another backup is already running (${LOCK_FILE})" >&2; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
LABEL="${1:-}"
DIR="${BACKUP_ROOT}/${STAMP}${LABEL:+-${LABEL}}"
mkdir -p "$DIR"

echo "==> Backing up PostgreSQL (${PG_DB}) from container ${PG_CONTAINER}"
docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc -f "/tmp/marivo-backup.dump"
docker cp "$PG_CONTAINER:/tmp/marivo-backup.dump" "$DIR/postgres.dump"
docker exec "$PG_CONTAINER" rm -f /tmp/marivo-backup.dump

if [ -n "$GARAGE_VOLUME" ]; then
  echo "==> Backing up Garage S3 data from docker volume ${GARAGE_VOLUME} via helper container"
  docker run --rm -v "${GARAGE_VOLUME}:/data:ro" -v "$DIR:/out" alpine \
    tar -czf /out/garage.tar.gz -C /data .
else
  echo "==> Backing up Garage S3 data (${GARAGE_DIR}) via helper container (garage image has no tar)"
  docker run --rm -v "$GARAGE_DIR:/data:ro" -v "$DIR:/out" alpine \
    tar -czf /out/garage.tar.gz -C /data .
fi

echo "==> Backup written to ${DIR}"
ls -lh "$DIR"

if [ -n "$KEEP" ]; then
  echo "==> Pruning ${BACKUP_ROOT} to the newest ${KEEP} backups"
  ls -1dt "$BACKUP_ROOT"/*/ 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do
    echo "    removing ${old}"
    rm -rf "$old"
  done
fi

echo "To restore: scripts/restore.sh ${DIR}"
