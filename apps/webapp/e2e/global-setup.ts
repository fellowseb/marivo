import { request } from "@playwright/test";
import { collectE2eUsers } from "./clerk-gc";

/**
 * Playwright globalSetup (#303): before any test runs, delete stale E2E Clerk
 * users (older than 2h) left behind by previous crashed/interrupted runs —
 * the age threshold keeps parallel CI runs from deleting each other's users.
 */
export default async function globalSetup() {
  const ctx = await request.newContext();
  try {
    await collectE2eUsers(ctx);
  } finally {
    await ctx.dispose();
  }
}
