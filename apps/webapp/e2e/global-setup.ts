import { request } from "@playwright/test";
import { collectE2eUsers } from "./clerk-gc";

/**
 * Playwright globalSetup (#303): before any test runs, delete every stale
 * E2E Clerk user left behind by previous (crashed/interrupted) runs — at
 * this point none can belong to the current run.
 */
export default async function globalSetup() {
  const ctx = await request.newContext();
  try {
    await collectE2eUsers(ctx);
  } finally {
    await ctx.dispose();
  }
}
