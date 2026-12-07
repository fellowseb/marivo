import { describe, it, expect } from "vitest";
import { currentReadWordIndex, highlightReadWords } from "./script.utils";

describe("highlightReadWords (#269)", () => {
  it("wraps the first ceil(progress * wordCount) words in the highlight span", () => {
    expect(highlightReadWords("un deux trois quatre", 0, "w")).toBe("un deux trois quatre");
    expect(highlightReadWords("un deux trois quatre", 0.25, "w")).toBe(
      '<span class="w">un</span> deux trois quatre',
    );
    expect(highlightReadWords("un deux trois quatre", 0.5, "w")).toBe(
      '<span class="w">un</span> <span class="w">deux</span> trois quatre',
    );
    expect(highlightReadWords("un deux trois quatre", 1, "w")).toBe(
      '<span class="w">un</span> <span class="w">deux</span> <span class="w">trois</span> <span class="w">quatre</span>',
    );
  });

  it("preserves whitespace tokens exactly", () => {
    expect(highlightReadWords("un  deux\ntrois", 0.2, "w")).toBe(
      '<span class="w">un</span>  deux\ntrois',
    );
    expect(highlightReadWords("un  deux\ntrois", 0.34, "w")).toBe(
      '<span class="w">un</span>  <span class="w">deux</span>\ntrois',
    );
  });

  it("clamps out-of-range progress and handles empty text", () => {
    expect(highlightReadWords("un deux", -1, "w")).toBe("un deux");
    expect(highlightReadWords("un deux", 2, "w")).toBe(
      '<span class="w">un</span> <span class="w">deux</span>',
    );
    expect(highlightReadWords("", 0.5, "w")).toBe("");
    expect(highlightReadWords("   ", 0.5, "w")).toBe("   ");
  });
});

describe("currentReadWordIndex (#269)", () => {
  it("returns the 0-based index of the word being read, null before the first word", () => {
    expect(currentReadWordIndex("un deux trois", 0)).toBeNull();
    expect(currentReadWordIndex("un deux trois", 0.2)).toBe(0);
    expect(currentReadWordIndex("un deux trois", 0.34)).toBe(1);
    expect(currentReadWordIndex("un deux trois", 1)).toBe(2);
    expect(currentReadWordIndex("", 0.5)).toBeNull();
  });
});
