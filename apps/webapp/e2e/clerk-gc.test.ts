import { describe, it, expect } from "vitest";
import {
  DEFAULT_MIN_AGE_MS,
  deleteUsersSql,
  filterE2eUsers,
  isE2eClerkEmail,
  isStaleE2eUser,
} from "./clerk-gc";

describe("e2e Clerk user GC helpers (#303)", () => {
  it("isE2eClerkEmail matches only e2e-*@example.com", () => {
    expect(isE2eClerkEmail("e2e-123e4567@example.com")).toBe(true);
    expect(isE2eClerkEmail("e2e-@example.com")).toBe(true);
    expect(isE2eClerkEmail("real-user@gmail.com")).toBe(false);
    expect(isE2eClerkEmail("e2e-spoof@example.com.evil.com")).toBe(false);
    expect(isE2eClerkEmail("prefix-e2e-x@example.com")).toBe(false);
    expect(isE2eClerkEmail("e2e-x@other.com")).toBe(false);
  });

  it("filterE2eUsers keeps only users having an e2e email address", () => {
    const users = [
      { id: "user_a", email_addresses: [{ email_address: "e2e-1@example.com" }] },
      { id: "user_b", email_addresses: [{ email_address: "bob@gmail.com" }] },
      {
        id: "user_c",
        email_addresses: [{ email_address: "x@y.z" }, { email_address: "e2e-2@example.com" }],
      },
      { id: "user_d" },
    ];
    expect(filterE2eUsers(users).map((u) => u.id)).toEqual(["user_a", "user_c"]);
  });

  it("deleteUsersSql builds an IN clause and escapes single quotes", () => {
    expect(deleteUsersSql(["user_abc", "user_def"])).toBe(
      "DELETE FROM users WHERE clerk_id IN ('user_abc', 'user_def');",
    );
    expect(deleteUsersSql(["user_o'neil"])).toBe(
      "DELETE FROM users WHERE clerk_id IN ('user_o''neil');",
    );
  });
});

describe("isStaleE2eUser — parallel-CI safety (#303)", () => {
  const now = 1_800_000_000_000;
  const e2eUser = (createdAt?: number) => ({
    id: "user_x",
    email_addresses: [{ email_address: "e2e-1@example.com" }],
    created_at: createdAt,
  });

  it("collects only e2e users older than the threshold", () => {
    expect(isStaleE2eUser(e2eUser(now - DEFAULT_MIN_AGE_MS - 1), now)).toBe(true);
    expect(isStaleE2eUser(e2eUser(now - DEFAULT_MIN_AGE_MS), now)).toBe(true);
    // a concurrent run's fresh user (minutes old) is NEVER collected
    expect(isStaleE2eUser(e2eUser(now - 5 * 60 * 1000), now)).toBe(false);
    // non-e2e users never collected, even when old
    expect(
      isStaleE2eUser(
        { id: "u", email_addresses: [{ email_address: "bob@gmail.com" }], created_at: 0 },
        now,
      ),
    ).toBe(false);
    // missing created_at: conservatively skipped
    expect(isStaleE2eUser(e2eUser(undefined), now)).toBe(false);
  });

  it("custom minAgeMs is honored", () => {
    expect(isStaleE2eUser(e2eUser(now - 10_000), now, 5_000)).toBe(true);
    expect(isStaleE2eUser(e2eUser(now - 10_000), now, 60_000)).toBe(false);
  });
});
