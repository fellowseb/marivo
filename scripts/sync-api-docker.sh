#!/usr/bin/env bash
# Re-syncs the dockerized dev API after a git pull that changed dependencies.
#
# Three stale-state fixes in one command:
#   1. Recreates the api container: individual-file bind mounts (pnpm-lock.yaml,
#      package.json, pnpm-workspace.yaml) track inodes, not paths, so `git pull`
#      leaves the container seeing pre-pull content while directory mounts
#      (apps/api) are current — a mismatch that breaks pnpm's frozen-lockfile
#      check.
#   2. Runs pnpm install inside the container: /app/node_modules is baked into
#      the image at build time and goes stale when the lockfile changes.
#   3. That install also rewrites apps/api/node_modules (bind-mounted from the
#      host) with symlinks that resolve against the container's own .pnpm store,
#      fixing ERR_MODULE_NOT_FOUND errors caused by host-side installs.
#
# Usage: pnpm dev:sync-api   (from anywhere in the repo)
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Recreating the api container (refreshes file bind mounts)..."
docker compose up -d --force-recreate api

echo "==> Syncing dependencies inside the container..."
# -T: no TTY (script context); service name, not a hardcoded container name
docker compose exec -T -u root -w /app api pnpm install --frozen-lockfile

echo "==> Waiting for the API to become ready..."
# the dev watcher restarts the app when node_modules changes; poll readiness
for _ in $(seq 1 30); do
  if curl -sf --max-time 2 http://localhost:3001/health/ready > /dev/null 2>&1; then
    echo "API is ready on http://localhost:3001"
    exit 0
  fi
  sleep 2
done

echo "WARNING: API did not report ready within 60s — check: docker logs marivo-api-1" >&2
exit 1
