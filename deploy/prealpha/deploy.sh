#!/usr/bin/env bash
# Prealpha deploy (issue #282): render garage config, take a pre-deploy
# snapshot, build + up the compose stack, install the webapp dist for Caddy.
# Run on the Pi from the repo root on the `prealpha` branch.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

ENV_FILE="${MARIVO_PREALPHA_ENV_FILE:-/etc/marivo-prealpha/env}"
CONFIG_DIR="${MARIVO_PREALPHA_CONFIG_DIR:-/etc/marivo-prealpha}"
# shellcheck disable=SC1090
set -a; source "$ENV_FILE"; set +a

echo "==> Rendering garage.toml"
mkdir -p "$CONFIG_DIR"
envsubst < deploy/prealpha/garage.toml.template > "$CONFIG_DIR/garage.toml"
chmod 600 "$CONFIG_DIR/garage.toml"

echo "==> Pre-deploy snapshot"
deploy/prealpha/pre-deploy.sh

echo "==> Building + starting the stack"
docker compose -f deploy/prealpha/compose.prealpha.yaml up -d --build

echo "==> Installing webapp dist for Caddy"
if [ -d apps/webapp/dist ]; then
  sudo mkdir -p /srv/marivo-prealpha/webapp
  sudo rsync -a --delete apps/webapp/dist/ /srv/marivo-prealpha/webapp/
  sudo systemctl reload caddy || true
fi

echo "==> Status"
docker compose -f deploy/prealpha/compose.prealpha.yaml ps
echo "Deploy done. Health: curl -s https://my-prealpha.marivo.app/api/health/ready (through the gate)"
