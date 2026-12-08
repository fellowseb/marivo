#!/usr/bin/env bash
# Backup the dev/prealpha persistent data (issue #279):
#   - PostgreSQL database (custom-format dump, restorable with pg_restore)
#   - Garage S3 data (meta + data bind-mounted under apps/api/dev/garage)
#
# Usage: scripts/backup.sh [label]
# Output: backups/<timestamp>[_<label>]/postgres.dump and garage.tar.gz
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PG_CONTAINER="${PG_CONTAINER:-marivo-postgres-1}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-marivo}"
GARAGE_DIR="${GARAGE_DIR:-apps/api/dev/garage}"

STAMP="$(date +%Y%m%d-%H%M%S)"
LABEL="${1:-}"
DIR="backups/${STAMP}${LABEL:+-${LABEL}}"
mkdir -p "$DIR"

echo "==> Backing up PostgreSQL (${PG_DB}) from container ${PG_CONTAINER}"
docker exec "$PG_CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" -Fc -f "/tmp/marivo-backup.dump"
docker cp "$PG_CONTAINER:/tmp/marivo-backup.dump" "$DIR/postgres.dump"
docker exec "$PG_CONTAINER" rm -f /tmp/marivo-backup.dump

echo "==> Backing up Garage S3 data (${GARAGE_DIR}) via helper container (garage image has no tar)"
docker run --rm -v "$ROOT/$GARAGE_DIR:/data:ro" -v "$ROOT/$DIR:/out" alpine \
  tar -czf /out/garage.tar.gz -C /data .

echo "==> Backup written to ${DIR}"
ls -lh "$DIR"
echo "To restore: scripts/restore.sh ${DIR}"
