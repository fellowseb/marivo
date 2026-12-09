import { request } from "@playwright/test";
import { collectE2eUsers } from "./clerk-gc";

/**
 * Playwright globalTeardown (#303): safety net — delete any stale E2E Clerk
 * user (older than 2h) a run failed to clean up itself (e.g. interrupted
 * before its finally); fresh users of parallel runs are never touched.
 */
export default async function globalTeardown() {
  const ctx = await request.newContext();
  try {
    await collectE2eUsers(ctx);
  } finally {
    await ctx.dispose();
  }
}
