import { describe, it, expect } from "vitest";
import { deleteUsersSql, filterE2eUsers, isE2eClerkEmail } from "./clerk-gc";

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
