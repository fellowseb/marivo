import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import z from "zod";

export const configSchema = z.object({
  server: z.object({
    port: z.number().int().positive(),
    corsOrigins: z.array(z.string().min(1)),
  }),
  postgres: z.object({
    host: z.string(),
    port: z.number().int().positive(),
    database: z.string(),
    username: z.string(),
    password: z.string(),
    pool: z.object({
      max: z.number().int().positive(),
      connectTimeout: z.number().int().nonnegative(),
      idleTimeout: z.number().int().nonnegative(),
      maxLifetime: z.number().int().nonnegative(),
    }),
  }),
  redis: z.object({
    host: z.string(),
    port: z.number().int().positive(),
  }),
  garage: z.object({
    endpoint: z.string(),
    accessKey: z.string(),
    secretKey: z.string(),
    adminUrl: z.string(),
    adminToken: z.string(),
    /** web (s3_web) endpoint used to build public object URLs */
    webEndpoint: z.string(),
    /** S3 endpoint as reachable from browsers, used to sign client-facing
     * presigned urls (empty = same as endpoint) */
    publicEndpoint: z.string(),
    /** root domain of the web endpoint; public URLs are virtual-host style: <bucket><rootDomain> */
    webRootDomain: z.string(),
  }),
  worker: z.object({
    apiKey: z.string(),
  }),
  logging: z.object({
    level: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]),
  }),
});

export type AppConfig = z.infer<typeof configSchema>;

/**
 * Logical mapping between JSON config paths and env vars.
 * Env vars always override the JSON files (12-factor); the value type is
 * coerced from the JSON default (number / boolean / string).
 */
export const ENV_VAR_MAP: Record<string, string> = {
  "server.port": "TRPC_PORT",
  "server.corsOrigins": "CORS_ORIGINS",
  "postgres.host": "POSTGRES_HOST",
  "postgres.port": "POSTGRES_PORT",
  "postgres.database": "POSTGRES_DB",
  "postgres.username": "POSTGRES_USERNAME",
  "postgres.password": "POSTGRES_PASSWORD",
  "postgres.pool.max": "POSTGRES_POOL_MAX",
  "postgres.pool.connectTimeout": "POSTGRES_CONNECT_TIMEOUT",
  "postgres.pool.idleTimeout": "POSTGRES_IDLE_TIMEOUT",
  "postgres.pool.maxLifetime": "POSTGRES_MAX_LIFETIME",
  "redis.host": "REDIS_HOST",
  "redis.port": "REDIS_PORT",
  "garage.endpoint": "GARAGE_ENDPOINT",
  "garage.accessKey": "GARAGE_ACCESS_KEY",
  "garage.secretKey": "GARAGE_SECRET_KEY",
  "garage.adminUrl": "GARAGE_ADMIN_URL",
  "garage.adminToken": "GARAGE_ADMIN_TOKEN",
  "garage.webEndpoint": "GARAGE_WEB_ENDPOINT",
  "garage.webRootDomain": "GARAGE_WEB_ROOT_DOMAIN",
  "garage.publicEndpoint": "GARAGE_PUBLIC_ENDPOINT",
  "worker.apiKey": "WORKER_API_KEY",
  "logging.level": "LOG_LEVEL",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepMerge(base: unknown, override: unknown): unknown {
  if (isPlainObject(base) && isPlainObject(override)) {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(override)) {
      out[key] = key in base ? deepMerge(base[key], value) : value;
    }
    return out;
  }
  return override;
}

function getPath(obj: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((acc, key) => (isPlainObject(acc) ? acc[key] : undefined), obj);
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let target: Record<string, unknown> = obj;
  for (const key of keys.slice(0, -1)) {
    const next = target[key];
    if (!isPlainObject(next)) {
      throw new Error(`Config path "${path}" conflicts with a non-object value`);
    }
    target = next;
  }
  target[keys[keys.length - 1]!] = value;
}

function coerceLike(defaultValue: unknown, raw: string, path: string): unknown {
  if (typeof defaultValue === "number") {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid number for config "${path}" from env: "${raw}"`);
    }
    return parsed;
  }
  if (typeof defaultValue === "boolean") {
    return raw === "true" || raw === "1";
  }
  if (Array.isArray(defaultValue)) {
    return raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return raw;
}

export interface LoadConfigOptions {
  env?: Record<string, string | undefined>;
  nodeEnv?: string;
  configDir?: string;
}

export function loadConfig(options: LoadConfigOptions = {}): AppConfig {
  const env = options.env ?? process.env;
  const configDir = options.configDir ?? resolve(import.meta.dirname, "../../config");
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? "development";

  const defaults = JSON.parse(readFileSync(resolve(configDir, "default.json"), "utf8")) as unknown;
  const envFile = resolve(configDir, `${nodeEnv}.json`);
  const layered = existsSync(envFile)
    ? deepMerge(defaults, JSON.parse(readFileSync(envFile, "utf8")))
    : defaults;

  const config = structuredClone(layered) as Record<string, unknown>;
  for (const [path, envVar] of Object.entries(ENV_VAR_MAP)) {
    const raw = env[envVar];
    if (raw !== undefined) {
      setPath(config, path, coerceLike(getPath(layered, path), raw, path));
    }
  }

  const parsed = configSchema.safeParse(config);
  if (!parsed.success) {
    throw new Error(`Invalid configuration: ${parsed.error.message}`);
  }
  assertRequiredEnv(parsed.data, env);
  return parsed.data;
}

/**
 * Fail fast when secrets/config that must come from the environment are
 * missing or empty (issue #282). Enabled by STRICT_ENV_VALIDATION=true in
 * the deployment env file (prealpha/prod): the JSON defaults ship empty
 * strings for local dev (where the api auto-provisions Garage via its admin
 * API, which is why garage.adminToken is required but the access/secret keys
 * may stay empty on first boot), so strictness is opt-in rather than tied to
 * NODE_ENV. CORS_ORIGINS must also be set explicitly so no localhost origin
 * leaks into a public deployment.
 */
const REQUIRED_PATHS = ["postgres.password", "garage.adminToken", "worker.apiKey"] as const;

function assertRequiredEnv(config: AppConfig, env: Record<string, string | undefined>): void {
  if (env["STRICT_ENV_VALIDATION"] !== "true") return;
  const missing: string[] = [];
  for (const path of REQUIRED_PATHS) {
    const envVar = ENV_VAR_MAP[path as keyof typeof ENV_VAR_MAP];
    const value = getPath(config, path);
    if (typeof value !== "string" || value.length === 0) {
      missing.push(envVar ?? path);
    }
  }
  for (const clerkVar of ["CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]) {
    if (!env[clerkVar]) missing.push(clerkVar);
  }
  if (!env["CORS_ORIGINS"]) missing.push("CORS_ORIGINS");
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables (STRICT_ENV_VALIDATION=true): ${missing.join(", ")}`,
    );
  }
}

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  cached ??= loadConfig();
  return cached;
}
