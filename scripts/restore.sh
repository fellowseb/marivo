#!/usr/bin/env bash
# Restore a backup produced by scripts/backup.sh (issues #279, #282).
#
# Usage:
#   scripts/restore.sh <backup-dir>                          # full restore into POSTGRES_DB (drops it first)
#   scripts/restore.sh <backup-dir> --into <db>             # restore drill: restore into a scratch DB, live DB untouched
#   scripts/restore.sh <backup-dir> --pg-only [--into <db>] # skip Garage
#
# Env: PG_CONTAINER, POSTGRES_USER, POSTGRES_DB, GARAGE_DIR, GARAGE_VOLUME
# (same meaning as in backup.sh).
#
# Full restore drops + recreates POSTGRES_DB. Stop dependent services first
# if they hold DB connections or open files in the garage data dir (garage
# keeps a sqlite WAL in meta/ — restoring under a running garage corrupts
# it):
#   docker compose stop api worker garage
# and restart them afterwards:
#   docker compose start api worker garage
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PG_CONTAINER="${PG_CONTAINER:-marivo-postgres-1}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-marivo}"
GARAGE_DIR="${GARAGE_DIR:-apps/api/dev/garage}"
case "$GARAGE_DIR" in /*) ;; *) GARAGE_DIR="$ROOT/$GARAGE_DIR" ;; esac
GARAGE_VOLUME="${GARAGE_VOLUME:-}"

BACKUP_DIR="${1:?usage: scripts/restore.sh <backup-dir> [--into <db>] [--pg-only]}"
case "$BACKUP_DIR" in /*) ;; *) BACKUP_DIR="$ROOT/$BACKUP_DIR" ;; esac
shift
TARGET_DB="$PG_DB"
PG_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --into) TARGET_DB="${2:?--into needs a database name}"; shift 2 ;;
    --pg-only) PG_ONLY=1; shift ;;
    *) echo "error: unknown option $1" >&2; exit 1 ;;
  esac
done

if [ ! -f "$BACKUP_DIR/postgres.dump" ]; then
  echo "error: $BACKUP_DIR must contain postgres.dump" >&2
  exit 1
fi

echo "==> Restoring PostgreSQL backup into database ${TARGET_DB} (container ${PG_CONTAINER})"
docker cp "$BACKUP_DIR/postgres.dump" "$PG_CONTAINER:/tmp/marivo-restore.dump"
if [ "$TARGET_DB" = "$PG_DB" ]; then
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS ${PG_DB};"
else
  docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS ${TARGET_DB};"
fi
docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "CREATE DATABASE ${TARGET_DB};"
docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$TARGET_DB" --no-owner --no-acl /tmp/marivo-restore.dump
docker exec "$PG_CONTAINER" rm -f /tmp/marivo-restore.dump

if [ "$PG_ONLY" -eq 1 ]; then
  echo "==> --pg-only: skipping Garage restore"
else
  if [ ! -f "$BACKUP_DIR/garage.tar.gz" ]; then
    echo "error: $BACKUP_DIR must contain garage.tar.gz (or pass --pg-only)" >&2
    exit 1
  fi
  if [ -n "$GARAGE_VOLUME" ]; then
    echo "==> Restoring Garage S3 data into docker volume ${GARAGE_VOLUME}"
    docker run --rm -v "${GARAGE_VOLUME}:/data" -v "$BACKUP_DIR:/in:ro" alpine \
      sh -c "rm -rf /data/meta /data/data && tar -xzf /in/garage.tar.gz -C /data"
  else
    echo "==> Restoring Garage S3 data into ${GARAGE_DIR}"
    docker run --rm -v "$GARAGE_DIR:/data" -v "$BACKUP_DIR:/in:ro" alpine \
      sh -c "rm -rf /data/meta /data/data && tar -xzf /in/garage.tar.gz -C /data"
  fi
fi

echo "==> Restore complete. Restart dependents if needed: docker compose start api worker"
