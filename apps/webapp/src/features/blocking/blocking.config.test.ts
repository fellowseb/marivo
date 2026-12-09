import { describe, it, expect, afterEach } from "vitest";
import { stageDevicePixelRatio } from "./blocking.config";

describe("stageDevicePixelRatio (#211)", () => {
  const original = window.devicePixelRatio;
  afterEach(() => {
    Object.defineProperty(window, "devicePixelRatio", { value: original, configurable: true });
  });

  it("returns the current devicePixelRatio", () => {
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    expect(stageDevicePixelRatio()).toBe(2);
  });

  it("is capped at 3", () => {
    Object.defineProperty(window, "devicePixelRatio", { value: 4, configurable: true });
    expect(stageDevicePixelRatio()).toBe(3);
  });

  it("falls back to 1 when unset", () => {
    Object.defineProperty(window, "devicePixelRatio", { value: 0, configurable: true });
    expect(stageDevicePixelRatio()).toBe(1);
  });
});
