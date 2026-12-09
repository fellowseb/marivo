import { request } from "@playwright/test";
import { collectE2eUsers } from "./clerk-gc";

/**
 * Playwright globalTeardown (#303): safety net — delete any E2E Clerk user
 * a run failed to clean up itself (e.g. interrupted before its finally).
 */
export default async function globalTeardown() {
  const ctx = await request.newContext();
  try {
    await collectE2eUsers(ctx);
  } finally {
    await ctx.dispose();
  }
}
