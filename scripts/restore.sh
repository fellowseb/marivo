#!/usr/bin/env bash
# Restore a backup produced by scripts/backup.sh (issue #279).
#
# Usage: scripts/restore.sh backups/<timestamp>[_<label>]
#
# Restores PostgreSQL (drop + recreate + pg_restore) and unpacks the Garage
# S3 data. Stop dependent services first if they hold DB connections:
#   docker compose stop api worker
# and restart them afterwards:
#   docker compose start api worker
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PG_CONTAINER="${PG_CONTAINER:-marivo-postgres-1}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-marivo}"
GARAGE_DIR="${GARAGE_DIR:-apps/api/dev/garage}"

BACKUP_DIR="${1:?usage: scripts/restore.sh backups/<timestamp>[_<label>]}"
if [ ! -f "$BACKUP_DIR/postgres.dump" ] || [ ! -f "$BACKUP_DIR/garage.tar.gz" ]; then
  echo "error: $BACKUP_DIR must contain postgres.dump and garage.tar.gz" >&2
  exit 1
fi

echo "==> Restoring PostgreSQL (${PG_DB}) into container ${PG_CONTAINER}"
docker cp "$BACKUP_DIR/postgres.dump" "$PG_CONTAINER:/tmp/marivo-restore.dump"
docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS ${PG_DB};"
docker exec "$PG_CONTAINER" psql -U "$PG_USER" -d postgres -c "CREATE DATABASE ${PG_DB};"
docker exec "$PG_CONTAINER" pg_restore -U "$PG_USER" -d "$PG_DB" --no-owner --no-acl /tmp/marivo-restore.dump
docker exec "$PG_CONTAINER" rm -f /tmp/marivo-restore.dump

echo "==> Restoring Garage S3 data into ${GARAGE_DIR}"
docker run --rm -v "$ROOT/$GARAGE_DIR:/data" -v "$ROOT/$BACKUP_DIR:/in:ro" alpine \
  sh -c "rm -rf /data/meta /data/data && tar -xzf /in/garage.tar.gz -C /data"

echo "==> Restore complete. Restart dependents if needed: docker compose start api worker"
