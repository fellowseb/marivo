#!/usr/bin/env bash
# Prealpha health check (issue #282): fails (and alerts via ntfy) when any
# compose service is unhealthy or the TLS cert expires in < 14 days.
# NTFY_TOPIC is set in /etc/marivo-prealpha/env.
set -uo pipefail

REPO="${REPO_DIR:?set REPO_DIR (repo clone on the host)}"
COMPOSE="docker compose -f $REPO/deploy/prealpha/compose.prealpha.yaml"
FAIL=0

unhealthy=$($COMPOSE ps --format json 2>/dev/null | python3 -c "
import json,sys
for line in sys.stdin:
    line=line.strip()
    if not line: continue
    s=json.loads(line)
    if s.get('Health','') not in ('healthy','') and s.get('State')=='running':
        print(s.get('Name'), s.get('Health'))
" 2>/dev/null || true)
if [ -n "$unhealthy" ]; then
  echo "unhealthy services: $unhealthy" >&2
  FAIL=1
fi

expiry=$(echo | openssl s_client -connect my-prealpha.marivo.app:443 -servername my-prealpha.marivo.app 2>/dev/null \
  | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
if [ -n "$expiry" ]; then
  days=$(( ($(date -d "$expiry" +%s) - $(date +%s)) / 86400 ))
  if [ "$days" -lt 14 ]; then
    echo "TLS cert expires in ${days}d ($expiry)" >&2
    FAIL=1
  fi
fi

if [ "$FAIL" -ne 0 ]; then
  if [ -n "${NTFY_TOPIC:-}" ]; then
    curl -s -o /dev/null -H "Title: marivo prealpha alert" \
      -d "prealpha health check failed on the Pi" "https://ntfy.sh/${NTFY_TOPIC}" || true
  fi
  exit 1
fi
echo "prealpha healthy"
