import { afterEach, describe, expect, it } from "vitest";
import {
  loadTimelinePosition,
  saveTimelinePosition,
  TIMELINE_POSITION_STORAGE_KEY,
} from "./blocking-timeline-position.lib";

describe("timeline position setting (#312)", () => {
  afterEach(() => localStorage.clear());

  it("defaults to bottom when nothing is stored", () => {
    expect(loadTimelinePosition()).toBe("bottom");
  });

  it("roundtrips top/bottom through localStorage", () => {
    saveTimelinePosition("top");
    expect(loadTimelinePosition()).toBe("top");
    saveTimelinePosition("bottom");
    expect(localStorage.getItem(TIMELINE_POSITION_STORAGE_KEY)).toBe("bottom");
    expect(loadTimelinePosition()).toBe("bottom");
  });

  it("falls back to bottom on an unknown stored value", () => {
    localStorage.setItem(TIMELINE_POSITION_STORAGE_KEY, "middle");
    expect(loadTimelinePosition()).toBe("bottom");
  });
});
