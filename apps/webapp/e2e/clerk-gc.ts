import type { APIRequestContext } from "@playwright/test";
import { execFileSync } from "node:child_process";

/**
 * Garbage collection for E2E Clerk users (#303). Each spec creates a fresh
 * `e2e-*@example.com` user and deletes it in a `finally`, but an interrupted
 * run leaks it — and the matching `users` DB row was never deleted at all.
 * `global-setup.ts` / `global-teardown.ts` call {@link collectE2eUsers} to
 * remove every leftover.
 */

const CLERK_API = "https://api.clerk.com/v1";

/** Marker for E2E-created Clerk users: `e2e-<uuid>@example.com`. */
export const E2E_EMAIL_PREFIX = "e2e-";
export const E2E_EMAIL_DOMAIN = "@example.com";

export interface ClerkUserLike {
  id: string;
  email_addresses?: { email_address: string }[];
  /** unix ms — present on Clerk user objects */
  created_at?: number;
}

/**
 * Only collect users at least this old (#303): a concurrently running CI
 * job's per-run users are minutes old, so an age threshold makes parallel
 * runs safe — we never delete another run's in-flight users.
 */
export const DEFAULT_MIN_AGE_MS = 2 * 60 * 60 * 1000; // 2h

/** Pure: is this email one of ours? */
export function isE2eClerkEmail(email: string): boolean {
  return email.startsWith(E2E_EMAIL_PREFIX) && email.endsWith(E2E_EMAIL_DOMAIN);
}

/** Pure: keep only the E2E users of a Clerk list-users page. */
export function filterE2eUsers<T extends ClerkUserLike>(users: T[]): T[] {
  return users.filter((u) =>
    (u.email_addresses ?? []).some((e) => isE2eClerkEmail(e.email_address)),
  );
}

/**
 * Pure: an E2E user is collectable only when it is at least `minAgeMs` old
 * (and has a created_at — without one we conservatively skip it). This is
 * what makes the GC safe with parallel CI runs.
 */
export function isStaleE2eUser(
  user: ClerkUserLike,
  nowMs: number,
  minAgeMs: number = DEFAULT_MIN_AGE_MS,
): boolean {
  const isE2e = (user.email_addresses ?? []).some((e) => isE2eClerkEmail(e.email_address));
  if (!isE2e || user.created_at == null) return false;
  return nowMs - user.created_at >= minAgeMs;
}

/** Pure: SQL deleting the `users` DB rows for the given clerk ids. FKs are
 *  ON DELETE SET NULL / CASCADE, so this never blocks. Ids are Clerk-generated
 *  (`user_...`), never user input — still quote-escape single quotes. */
export function deleteUsersSql(clerkIds: string[]): string {
  const ids = clerkIds.map((id) => `'${id.replaceAll("'", "''")}'`).join(", ");
  return `DELETE FROM users WHERE clerk_id IN (${ids});`;
}

export function clerkApiHeaders(): Record<string, string> {
  const secret = process.env.E2E_CLERK_SECRET_KEY;
  if (!secret) throw new Error("E2E_CLERK_SECRET_KEY is not set");
  return { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" };
}

/** Runs a SQL statement against the dev database container. */
export function psql(sql: string): string {
  const container = process.env.E2E_POSTGRES_CONTAINER ?? "marivo-postgres-1";
  return execFileSync(
    "docker",
    ["exec", container, "psql", "-U", "postgres", "-d", "marivo", "-t", "-A", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

/** Deletes the `users` DB row for a clerk id (no-op if already gone). */
export function deleteDbUser(clerkId: string): void {
  psql(deleteUsersSql([clerkId]));
}

/** Lists ALL E2E users across pagination (Clerk caps list pages). */
export async function listE2eUsers(
  request: APIRequestContext,
  opts: { minAgeMs?: number } = {},
): Promise<ClerkUserLike[]> {
  const minAgeMs = opts.minAgeMs ?? DEFAULT_MIN_AGE_MS;
  const nowMs = Date.now();
  const headers = clerkApiHeaders();
  const out: ClerkUserLike[] = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const res = await request.get(`${CLERK_API}/users`, {
      headers,
      params: { limit: String(limit), offset: String(offset) },
    });
    if (!res.ok()) throw new Error(`Clerk list users failed: ${res.status()} ${await res.text()}`);
    const body = (await res.json()) as { data: ClerkUserLike[]; total_count: number };
    out.push(...body.data.filter((u) => isStaleE2eUser(u, nowMs, minAgeMs)));
    if (offset + limit >= body.total_count || body.data.length === 0) break;
  }
  return out;
}

/**
 * Deletes stale E2E Clerk users (and their DB rows). Only users at least
 * `minAgeMs` old are collected, so parallel CI runs never delete each
 * other's in-flight per-run users (#303). Called from globalSetup and
 * globalTeardown to catch leftovers from crashed/interrupted runs.
 */
export async function collectE2eUsers(
  request: APIRequestContext,
  opts: { minAgeMs?: number } = {},
): Promise<number> {
  if (!process.env.E2E_CLERK_SECRET_KEY) {
    console.warn("[e2e-gc] E2E_CLERK_SECRET_KEY not set — skipping Clerk user GC");
    return 0;
  }
  const users = await listE2eUsers(request, opts);
  for (const user of users) {
    const res = await request.delete(`${CLERK_API}/users/${user.id}`, {
      headers: clerkApiHeaders(),
    });
    if (!res.ok() && res.status() !== 404) {
      console.error(`[e2e-gc] Clerk delete ${user.id} failed: ${res.status()} ${await res.text()}`);
      continue;
    }
    try {
      deleteDbUser(user.id);
    } catch (e) {
      console.error(`[e2e-gc] DB delete for ${user.id} failed:`, e);
    }
    console.log(`[e2e-gc] deleted stale e2e user ${user.id}`);
  }
  if (users.length > 0) console.log(`[e2e-gc] collected ${users.length} stale e2e user(s)`);
  return users.length;
}
