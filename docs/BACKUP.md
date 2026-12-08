# Backup & restore (issue #279)

Persistent dev/prealpha data lives in two places:

- **PostgreSQL** — docker volume `postgres_data` (container `marivo-postgres-1`)
- **Garage (S3)** — bind mount `apps/api/dev/garage/{meta,data}`

## Backup

```bash
scripts/backup.sh [label]   # -> backups/<timestamp>[_<label>]/postgres.dump + garage.tar.gz
```

`postgres.dump` is a custom-format (`pg_dump -Fc`) dump; `garage.tar.gz` is a tar of the garage meta+data dirs.

## Restore

```bash
docker compose stop api worker        # release DB connections
scripts/restore.sh backups/<timestamp>[_<label>]
docker compose start api worker
```

Restore drops and recreates the `marivo` database and `pg_restore`s the dump, then unpacks the garage data over `apps/api/dev/garage`.

## PostgreSQL major-version upgrade runbook

Minor upgrades (18.x -> 18.y): change the image tag in `compose.yaml`, `docker compose up -d postgres`. Data dir is compatible.

Major upgrades (18 -> 19): the data directory is NOT compatible — the container refuses to start (this crash-looped dev once). Procedure:

1. `scripts/backup.sh pre-upgrade`
2. `docker compose rm -sf postgres` and remove the old data volume: `docker volume rm marivo_postgres_data`
3. Bump `image:` in `compose.yaml` to the new major (e.g. `postgres:19`)
4. `docker compose up -d postgres` — a fresh volume is initialized (schema.sql runs via docker-entrypoint-initdb.d)
5. `scripts/restore.sh backups/<pre-upgrade>` (stop api, worker AND garage
   first — garage holds a sqlite WAL in its meta dir; restoring under a
   running garage corrupts it)
6. `docker compose up -d` (api, worker, …), then smoke-test: login, open a play, run an import.

For larger datasets prefer `pg_upgrade --link` (both versions installed) over dump/restore; at prealpha scale dump/restore is simpler and is verified by the backup above. Garage upgrades are independent — back up its dirs and follow its release notes.

## Prealpha scheduled backups (issue #282)

`scripts/backup.sh` / `scripts/restore.sh` accept env overrides used by the
prealpha systemd timer on the Pi (see `deploy/prealpha/`):

- `PG_CONTAINER`, `POSTGRES_DB` — prealpha container/DB names
- `GARAGE_DIR` (absolute HDD path) or `GARAGE_VOLUME` (docker volume) — garage data source
- `BACKUP_ROOT` — output root (default `backups/`; prealpha uses the HDD)
- `KEEP` — prune to the newest N backup dirs after each run (28 scheduled, 10 pre-deploy)
- runs are serialized with `flock` so cron + manual runs never overlap

Restore drill without touching the live DB:
`scripts/restore.sh <backup-dir> --into marivo_prealpha_restore_check --pg-only`
then verify row counts and drop the scratch DB. Full restore (drops the live
DB): `scripts/restore.sh <backup-dir>`.
