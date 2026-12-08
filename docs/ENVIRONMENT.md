# Environment variables

All secrets live in env files on the deployment host (e.g.
`/etc/<deployment>/env`, mode `0600`, never committed — `.env*` is
gitignored and CI runs gitleaks). This page documents what each variable is
for; `apps/api/.env.example`, `apps/webapp/.env.production.example` and
`apps/storefront/.env.example` are the fill-in templates.

## API (runtime, server-side)

Mapped onto `apps/api/config/default.json` via `ENV_VAR_MAP` in
`apps/api/src/infra/config.ts` (env always overrides the JSON defaults):

| Variable                                                                                          | Purpose                                                                                                                                |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `TRPC_PORT`                                                                                       | listen port (default 3001)                                                                                                             |
| `CORS_ORIGINS`                                                                                    | comma-separated allowlist of web origins allowed to call the API (credentials enabled). **Required when `STRICT_ENV_VALIDATION=true`** |
| `STRICT_ENV_VALIDATION`                                                                           | set to `true` in deployment env files: boot fails fast listing any missing required variable below                                     |
| `POSTGRES_HOST/PORT/DB/USERNAME/PASSWORD`                                                         | database connection; password required under strict validation                                                                         |
| `POSTGRES_POOL_MAX`, `POSTGRES_CONNECT_TIMEOUT`, `POSTGRES_IDLE_TIMEOUT`, `POSTGRES_MAX_LIFETIME` | pool sizing (seconds)                                                                                                                  |
| `REDIS_HOST`, `REDIS_PORT`                                                                        | message broker                                                                                                                         |
| `GARAGE_ENDPOINT`, `GARAGE_ACCESS_KEY`, `GARAGE_SECRET_KEY`                                       | S3 storage. Access/secret may stay empty on first boot: the api provisions key + bucket via the admin API                              |
| `GARAGE_ADMIN_URL`, `GARAGE_ADMIN_TOKEN`                                                          | Garage admin API (bucket/key provisioning); token required under strict validation                                                     |
| `WORKER_API_KEY`                                                                                  | shared api ↔ worker auth; required under strict validation                                                                             |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`                                                       | Clerk application keys; required under strict validation                                                                               |
| `LOG_LEVEL`                                                                                       | `trace                                                                                                                                 | debug | info | warn | error | fatal` |
| `IMPORT_SCRIPTS_MISTRAL_API_KEY_DEV`                                                              | dev-only Mistral key for script imports                                                                                                |

Under `STRICT_ENV_VALIDATION=true` the api throws at boot, listing every
missing variable, if any of: `POSTGRES_PASSWORD`, `GARAGE_ADMIN_TOKEN`,
`WORKER_API_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`,
`CORS_ORIGINS`.

## Worker (runtime)

`API_URL`, `REDIS_URL`, `WORKER_API_KEY` (same value as the api),
`MISTRAL_API_KEY` (only if imports run in this deployment).

## Webapp (build-time only, baked into `dist/`)

| Variable                     | Purpose                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `VITE_MARIVO_TRPC_API_URL`   | API base URL, e.g. `https://<webapp-host>` (Caddy proxies `/trpc*`, `/api/*`, `/health*`) |
| `VITE_CLERK_PUBLISHABLE_KEY` | publishable key of the Clerk application for this deployment                              |
| `VITE_LOG_LEVEL`             | optional client log level                                                                 |

See `apps/webapp/.env.production.example`.

## Storefront (build-time only)

| Variable       | Purpose                                             |
| -------------- | --------------------------------------------------- |
| `VITE_APP_URL` | URL the "try-out" button links to (the webapp host) |

See `apps/storefront/.env.example`.

## Rule of thumb

Build-time `VITE_*` variables are public by nature — never put secrets in
them. Anything secret goes in the host env file only.
