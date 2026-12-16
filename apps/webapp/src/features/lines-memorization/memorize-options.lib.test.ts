import { describe, it, expect } from "vitest";
import {
  selectMemorizeLines,
  hiddenLineIds,
  defaultMemorizeOptions,
  type MemorizeLineInput,
  type OutlineEntry,
  type MemorizeOptions,
} from "./memorize-options.lib";

const OUTLINE: OutlineEntry[] = [
  { lineId: "h1", heading: "Act I", headingLevel: 0 },
  { lineId: "h2", heading: "Act II", headingLevel: 0 },
];

// Act I: heading, cue (freetext), my line, other line
// Act II: heading, my line
const LINES: MemorizeLineInput[] = [
  { id: "h1", type: "heading", text: "Act I", characters: [] },
  { id: "cue1", type: "freetext", text: "Lights up.", characters: [] },
  { id: "mine1", type: "chartext", text: "To be or not to be", characters: ["c1"] },
  { id: "other1", type: "chartext", text: "What is that?", characters: ["c2"] },
  { id: "h2", type: "heading", text: "Act II", characters: [] },
  { id: "mine2", type: "chartext", text: "We are such stuff", characters: ["c1"] },
];

const base = (over: Partial<MemorizeOptions> = {}): MemorizeOptions => ({
  ...defaultMemorizeOptions(OUTLINE),
  ...over,
});

describe("selectMemorizeLines", () => {
  it("selects all speakable lines of all parts by default (headings excluded)", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base());
    expect(out.map((l) => l.id)).toEqual(["cue1", "mine1", "other1", "mine2"]);
  });

  it("filters by part", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ selectedPartIds: ["h2"] }));
    expect(out.map((l) => l.id)).toEqual(["mine2"]);
  });

  it("character filter keeps only that character's lines", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ characterId: "c1" }));
    expect(out.map((l) => l.id)).toEqual(["mine1", "mine2"]);
  });

  it("onlyCueLines keeps my lines AND the line directly preceding them", () => {
    const out = selectMemorizeLines(
      LINES,
      OUTLINE,
      base({ characterId: "c1", onlyCueLines: true }),
    );
    // cue1 directly precedes mine1; mine2 has h2 before it (a heading, not mine)
    expect(out.map((l) => l.id)).toEqual(["cue1", "mine1", "mine2"]);
  });

  it("randomize returns a permutation of the same lines", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ randomize: true }));
    expect(out.map((l) => l.id).sort()).toEqual(["cue1", "mine1", "mine2", "other1"]);
  });
});

describe("hiddenLineIds", () => {
  it("returns my character's line ids only when hideMyLines is on", () => {
    expect(hiddenLineIds(LINES, base({ characterId: "c1", hideMyLines: true }))).toEqual(
      new Set(["mine1", "mine2"]),
    );
    expect(hiddenLineIds(LINES, base({ characterId: "c1" })).size).toBe(0);
    expect(hiddenLineIds(LINES, base({ hideMyLines: true })).size).toBe(0);
  });
});
