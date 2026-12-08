# Prealpha deployment (issue #282)

Repo-side deploy assets for a single-host prealpha deployment. Webapp host:
**`https://my-prealpha.marivo.app`** (linked from the storefront at
`https://marivo.app` via its `VITE_APP_URL`). The detailed network/DNS/host
plan lives outside the repo (private ops doc); this README stays generic.
Host-specific values are parameterized: `MARIVO_PREALPHA_HDD` (data disk
mount), `MARIVO_PREALPHA_ENV_FILE` (secrets env file), `MARIVO_PREALPHA_CONFIG_DIR`
(rendered configs), `REPO_DIR` (repo clone on the host).

```
deploy/prealpha/
├── compose.prealpha.yaml      # docker project marivo-prealpha (api, worker, postgres, redis, garage)
├── Caddyfile                  # edge: TLS (LE DNS-01/OVH), basic-auth gate, headers, /trpc -> api, static webapp
├── garage.toml.template       # rendered to /etc/marivo-prealpha/garage.toml by deploy.sh
├── deploy.sh                  # render configs + build webapp + pre-deploy snapshot + compose up
├── pre-deploy.sh              # pre-deploy DB+S3 snapshot (keep last 10)
├── health-check.sh            # containers + TLS expiry check, alerts via ntfy
└── systemd/                   # caddy.service, backup (.service/.timer every 6h keep 28), health (.service/.timer hourly)
```

## One-time Pi setup

1. Clone the repo on the host (`prealpha` branch) at `$REPO_DIR`, with the
   data disk mounted at `$MARIVO_PREALPHA_HDD`; create the data dirs:
   `sudo mkdir -p $MARIVO_PREALPHA_HDD/marivo-prealpha/{postgres,redis,garage/{meta,data},backups/{postgres,pre-deploy}}`
2. Secrets: `$MARIVO_PREALPHA_ENV_FILE` (mode `0600`) with `MARIVO_PREALPHA_HDD`,
   `REPO_DIR`, `MARIVO_PREALPHA_CONFIG_DIR` and
   `POSTGRES_USER/POSTGRES_PASSWORD/POSTGRES_DB=marivo_prealpha`,
   `GARAGE_RPC_SECRET`, `GARAGE_ADMIN_TOKEN`, `GARAGE_METRICS_TOKEN`,
   `WORKER_API_KEY`, prealpha `CLERK_PUBLISHABLE_KEY`/`CLERK_SECRET_KEY`,
   `CORS_ORIGINS=https://my-prealpha.marivo.app`, `STRICT_ENV_VALIDATION=true`,
   `NODE_ENV=production`, `GARAGE_ENDPOINT=http://garage:3900`,
   `GARAGE_ADMIN_URL=http://garage:3903`, `REDIS_HOST=redis`,
   `POSTGRES_HOST=postgres`, optional `NTFY_TOPIC`. The full variable list is
   documented in `docs/ENVIRONMENT.md`.
   Generate secrets: `openssl rand -hex 32` (rpc/admin/metrics/worker),
   Clerk keys from the prealpha Clerk application dashboard.
   `GARAGE_ACCESS_KEY`/`GARAGE_SECRET_KEY` may stay empty: the api provisions
   key + bucket on first boot via the Garage admin API (#166).
3. Caddy: `xcaddy build --with github.com/caddy-dns/ovh`, install to
   `/usr/local/bin/caddy`, a caddy env file (0600) with
   `OVH_API_TOKEN=...`, and a basic-auth users file generated from the tester
   list (`caddy hash-password` per password) at the path the Caddyfile imports
   (0600).
4. Install systemd units from `deploy/prealpha/systemd/` into
   `/etc/systemd/system/`, `systemctl daemon-reload`, enable+start the timers
   and caddy.
5. Firewall: allow only the Caddy port (8443/tcp) publicly; restrict
   22/80/445 to the LAN CIDR.

## Deploy flow (every release)

On the laptop: build webapp + storefront with prealpha env and transfer:

```bash
cd apps/webapp
VITE_MARIVO_TRPC_API_URL=https://my-prealpha.marivo.app \
VITE_CLERK_PUBLISHABLE_KEY=pk_prealpha_... pnpm build        # -> dist/
cd ../storefront
VITE_APP_URL=https://my-prealpha.marivo.app pnpm build         # storefront link (deployed to prod storefront hosting)
```

On the host:

```bash
cd "$REPO_DIR" && git checkout prealpha && git pull
./deploy/prealpha/deploy.sh        # renders garage.toml, pre-deploy snapshot, compose up --build
```

`deploy.sh` also copies `apps/webapp/dist` to `/srv/marivo-prealpha/webapp`
and reloads caddy. Healthcheck: `docker compose -f deploy/prealpha/compose.prealpha.yaml ps`

- `curl -s https://my-prealpha.marivo.app/health/ready` (through the gate).

## Backups & restore drills

- Every 6 h the systemd timer runs `scripts/backup.sh` (keep 28) into
  `<HDD>/marivo-prealpha/backups/postgres`; before each deploy
  `pre-deploy.sh` snapshots (keep 10) into `.../backups/pre-deploy`.
- Weekly `rclone sync` of `$MARIVO_PREALPHA_HDD/marivo-prealpha/garage` into
  `$MARIVO_PREALPHA_HDD/marivo-prealpha/backups/garage/` (owner action).
- Restore drill (mandatory before first launch, then monthly):
  `scripts/restore.sh <backup-dir> --into marivo_prealpha_restore_check --pg-only`
  then verify row counts / `/health/ready` against a throwaway api, then drop
  the scratch DB. Full restore: `scripts/restore.sh <backup-dir>` (drops
  `marivo_prealpha`; stop api+worker first).

## Rollback

`docker compose -f deploy/prealpha/compose.prealpha.yaml down`, restore the
latest pre-deploy snapshot if the DB changed, `git checkout <prev>` on the
prealpha branch, re-run `deploy.sh`.
