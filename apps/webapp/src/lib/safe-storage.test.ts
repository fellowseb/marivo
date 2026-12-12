import { afterEach, describe, expect, it, vi } from "vitest";
import { safeSetItem, SCRIPT_STATE_STORAGE_PREFIX } from "./safe-storage";

function seedScriptState(keySuffix: string, savedAt: string, size = 10): void {
  const value = JSON.stringify({ version: 1, savedAt, state: "x".repeat(size) });
  localStorage.setItem(SCRIPT_STATE_STORAGE_PREFIX + keySuffix, value);
}

describe("safeSetItem", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("writes normally when there is room", () => {
    expect(safeSetItem("k", "v")).toBe(true);
    expect(localStorage.getItem("k")).toBe("v");
  });

  it("on QuotaExceededError evicts the oldest script-state entries and retries", () => {
    // 7 script states; the first retry keeps the 5 newest (evicts the 2 oldest)
    for (let i = 0; i < 7; i++) {
      seedScriptState(`s${i}`, `2026-0${i + 1}-01T00:00:00Z`);
    }
    localStorage.setItem("other-pref", "keep-me");
    const realSet = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string,
    ) {
      calls++;
      if (calls === 1) {
        throw new DOMException("quota", "QuotaExceededError");
      }
      return realSet.call(this, k, v);
    });
    expect(safeSetItem("marivo:script-panels-layout", "{}")).toBe(true);
    expect(localStorage.getItem("marivo:script-panels-layout")).toBe("{}");
    // two oldest script states evicted, the five newest and unrelated prefs kept
    expect(localStorage.getItem(SCRIPT_STATE_STORAGE_PREFIX + "s0")).toBeNull();
    expect(localStorage.getItem(SCRIPT_STATE_STORAGE_PREFIX + "s1")).toBeNull();
    expect(localStorage.getItem(SCRIPT_STATE_STORAGE_PREFIX + "s6")).not.toBeNull();
    expect(localStorage.getItem("other-pref")).toBe("keep-me");
  });

  it("gives up gracefully (returns false, no throw) when the quota keeps failing", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(safeSetItem("k", "v")).toBe(false);
  });

  it("warns and returns false on non-quota errors without evicting", () => {
    seedScriptState("s1", "2026-01-01T00:00:00Z");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(safeSetItem("k", "v")).toBe(false);
    expect(localStorage.getItem(SCRIPT_STATE_STORAGE_PREFIX + "s1")).not.toBeNull();
  });
});
