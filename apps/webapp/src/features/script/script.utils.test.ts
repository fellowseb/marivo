import { describe, it, expect } from "vitest";
import {
  buildScriptOutline,
  currentReadWordIndex,
  highlightCurrentWord,
  isDeletionDraft,
} from "./script.utils";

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

describe("buildScriptOutline (#275)", () => {
  const line = (id: string, type: "heading" | "chartext" | "freetext") =>
    ({ id, type, lastModifiedDate: new Date(0) }) as never;
  const headingContent = (id: string, text: string, deleted = false) =>
    ({
      id,
      lineId: id,
      type: "saved_version",
      version: 1,
      lastModifiedDate: new Date(0),
      authorUsername: "u",
      lineType: "heading",
      text,
      headingLevel: 1,
      deleted,
    }) as never;

  it("builds the outline from heading lines with resolvable content", () => {
    const linesOrder = ["h1", "l1", "h2"];
    const lines = new Map([
      ["h1", line("h1", "heading")],
      ["l1", line("l1", "chartext")],
      ["h2", line("h2", "heading")],
    ]);
    const lineContents = new Map([
      ["h1", headingContent("h1", "Acte I")],
      ["h2", headingContent("h2", "Scène 1")],
    ]);
    const lineToContents = new Map([
      ["h1", { versions: ["h1"], sharedDrafts: [] }],
      ["h2", { versions: ["h2"], sharedDrafts: [] }],
    ]);
    expect(buildScriptOutline(linesOrder, lines, lineContents, lineToContents)).toEqual([
      { lineId: "h1", heading: "Acte I", headingLevel: 1 },
      { lineId: "h2", heading: "Scène 1", headingLevel: 1 },
    ]);
  });

  it("skips headings with no resolvable content instead of throwing", () => {
    const linesOrder = ["h1", "hOrphan", "h2"];
    const lines = new Map([
      ["h1", line("h1", "heading")],
      ["hOrphan", line("hOrphan", "heading")],
      ["h2", line("h2", "heading")],
    ]);
    const lineContents = new Map([
      ["h1", headingContent("h1", "Acte I")],
      ["h2", headingContent("h2", "Scène 1")],
    ]);
    // hOrphan: entry exists but its only version content was removed
    const lineToContents = new Map([
      ["h1", { versions: ["h1"], sharedDrafts: [] }],
      ["hOrphan", { versions: ["hOrphan"], sharedDrafts: [] }],
      ["h2", { versions: ["h2"], sharedDrafts: [] }],
    ]);
    expect(() => buildScriptOutline(linesOrder, lines, lineContents, lineToContents)).not.toThrow();
    expect(buildScriptOutline(linesOrder, lines, lineContents, lineToContents)).toEqual([
      { lineId: "h1", heading: "Acte I", headingLevel: 1 },
      { lineId: "h2", heading: "Scène 1", headingLevel: 1 },
    ]);
  });

  it("skips deleted heading content", () => {
    const linesOrder = ["h1"];
    const lines = new Map([["h1", line("h1", "heading")]]);
    const lineContents = new Map([["h1", headingContent("h1", "Acte I", true)]]);
    const lineToContents = new Map([["h1", { versions: ["h1"], sharedDrafts: [] }]]);
    expect(buildScriptOutline(linesOrder, lines, lineContents, lineToContents)).toEqual([]);
  });
});

describe("isDeletionDraft (#277)", () => {
  const base = {
    id: "c1",
    lineId: "l1",
    version: 0,
    lastModifiedDate: new Date(0),
    authorUsername: "u",
  };
  it("is true only for drafts marked deleted", () => {
    expect(
      isDeletionDraft({
        ...base,
        lineType: "chartext",
        text: "x",
        characters: [],
        type: "draft",
        deleted: true,
      }),
    ).toBe(true);
    expect(
      isDeletionDraft({
        ...base,
        lineType: "chartext",
        text: "x",
        characters: [],
        type: "draft",
        deleted: false,
      }),
    ).toBe(false);
    expect(
      isDeletionDraft({ ...base, lineType: "chartext", text: "x", characters: [], type: "draft" }),
    ).toBe(false);
    // a saved_version marked deleted is NOT a deletion draft (already persisted)
    expect(
      isDeletionDraft({
        ...base,
        lineType: "chartext",
        text: "x",
        characters: [],
        type: "saved_version",
        deleted: true,
      }),
    ).toBe(false);
    expect(isDeletionDraft(undefined)).toBe(false);
    expect(isDeletionDraft(null)).toBe(false);
  });
});
