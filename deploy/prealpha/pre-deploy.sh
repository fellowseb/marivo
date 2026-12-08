#!/usr/bin/env bash
# Pre-deploy snapshot for the prealpha stack (issue #282): runs before every
# `compose up` deploy, keeps the last 10 pre-deploy backups on the HDD.
# Called from the deploy flow in deploy/prealpha/README.md.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

export PG_CONTAINER="${PG_CONTAINER:-marivo-prealpha-postgres-1}"
export POSTGRES_DB="${POSTGRES_DB:-marivo_prealpha}"
export GARAGE_DIR="${GARAGE_DIR:-/mnt/thinkmachine_backup/marivo-prealpha/garage}"
export BACKUP_ROOT="${BACKUP_ROOT:-/mnt/thinkmachine_backup/marivo-prealpha/backups/pre-deploy}"
export KEEP="${KEEP:-10}"

exec "$ROOT/scripts/backup.sh" pre-deploy
