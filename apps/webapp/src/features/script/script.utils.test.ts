import { describe, it, expect } from "vitest";
import { currentReadWordIndex, highlightCurrentWord } from "./script.utils";

describe("currentReadWordIndex (#269)", () => {
  it("returns the 0-based index of the word being read, null before the first word", () => {
    expect(currentReadWordIndex("un deux trois", 0)).toBeNull();
    expect(currentReadWordIndex("un deux trois", 0.2)).toBe(0);
    expect(currentReadWordIndex("un deux trois", 0.34)).toBe(1);
    expect(currentReadWordIndex("un deux trois", 1)).toBe(2);
    expect(currentReadWordIndex("", 0.5)).toBeNull();
  });
});

describe("highlightCurrentWord (#269)", () => {
  it("wraps ONLY the word currently being read, not the previous ones", () => {
    expect(highlightCurrentWord("un deux trois quatre", 0, "w")).toBe("un deux trois quatre");
    expect(highlightCurrentWord("un deux trois quatre", 0.25, "w")).toBe(
      '<span class="w">un</span> deux trois quatre',
    );
    expect(highlightCurrentWord("un deux trois quatre", 0.5, "w")).toBe(
      'un <span class="w">deux</span> trois quatre',
    );
    expect(highlightCurrentWord("un deux trois quatre", 1, "w")).toBe(
      'un deux trois <span class="w">quatre</span>',
    );
  });

  it("wraps exactly one span and preserves whitespace tokens", () => {
    const out = highlightCurrentWord("un  deux\ntrois", 0.2, "w");
    expect(out).toBe('<span class="w">un</span>  deux\ntrois');
    expect(out.match(/<span/g)).toHaveLength(1);
    expect(highlightCurrentWord("", 0.5, "w")).toBe("");
    expect(highlightCurrentWord("   ", 0.5, "w")).toBe("   ");
  });

  it("excludes solitary punctuation from the reading process (#269)", () => {
    // "—" is not a word: 2 words only, never highlighted on its own
    expect(currentReadWordIndex("un — deux", 0.5)).toBe(0);
    expect(currentReadWordIndex("un — deux", 1)).toBe(1);
    expect(highlightCurrentWord("un — deux", 0.5, "w")).toBe('<span class="w">un</span> — deux');
    expect(highlightCurrentWord("un — deux", 1, "w")).toBe('un — <span class="w">deux</span>');
    // punctuation attached to a word stays part of that word
    expect(highlightCurrentWord("oui, non.", 1, "w")).toBe('oui, <span class="w">non.</span>');
    // a line of only punctuation has no words
    expect(currentReadWordIndex("— … !", 1)).toBeNull();
    expect(highlightCurrentWord("— … !", 1, "w")).toBe("— … !");
  });
});
