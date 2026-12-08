#!/usr/bin/env bash
# Pre-deploy snapshot for the prealpha stack (issue #282): runs before every
# `compose up` deploy, keeps the last 10 pre-deploy backups on the HDD.
# Called from the deploy flow in deploy/prealpha/README.md.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

export PG_CONTAINER="${PG_CONTAINER:-marivo-prealpha-postgres-1}"
export POSTGRES_DB="${POSTGRES_DB:-marivo_prealpha}"
export GARAGE_DIR="${GARAGE_DIR:-${MARIVO_PREALPHA_HDD:?set MARIVO_PREALPHA_HDD (data disk mount)}/marivo-prealpha/garage}"
export BACKUP_ROOT="${BACKUP_ROOT:-${MARIVO_PREALPHA_HDD:?set MARIVO_PREALPHA_HDD}/marivo-prealpha/backups/pre-deploy}"
export KEEP="${KEEP:-10}"

exec "$ROOT/scripts/backup.sh" pre-deploy
