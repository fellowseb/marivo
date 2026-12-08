import cors from "cors";
import { getConfig } from "./config.ts";

/**
 * CORS middleware restricted to the configured allowlist
 * (server.corsOrigins / CORS_ORIGINS, issue #282). Credentials are enabled
 * because Clerk session cookies ride along on tRPC calls; the cors package
 * reflects the request origin only when it is listed, so unknown origins get
 * no CORS headers at all.
 */
export function appCors(origins: string[] = getConfig().server.corsOrigins) {
  return cors({ credentials: true, origin: origins });
}
