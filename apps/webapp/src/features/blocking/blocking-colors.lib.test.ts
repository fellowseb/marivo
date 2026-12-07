import { describe, it, expect } from "vitest";
import { STAGE_COLORS } from "./blocking.config";
import { currentLineColors } from "./blocking-colors.lib";

describe("currentLineColors", () => {
  it("falls back to the STAGE_COLORS constants when CSS tokens are not resolvable (jsdom)", () => {
    const colors = currentLineColors();
    expect(colors.stroke).toBe(STAGE_COLORS.current);
    expect(colors.fill).toBe(STAGE_COLORS.currentFill);
  });

  it("caches per theme and returns the same object while the theme is unchanged", () => {
    expect(currentLineColors()).toBe(currentLineColors());
  });
});
