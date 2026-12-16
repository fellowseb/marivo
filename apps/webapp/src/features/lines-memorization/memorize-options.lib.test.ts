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
  ...defaultMemorizeOptions(OUTLINE, "c1"),
  ...over,
});

describe("selectMemorizeLines", () => {
  it("by default includes ALL lines of the selected parts, spoken except mine (#326)", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base());
    // headings excluded; every character's lines are read aloud EXCEPT the
    // selected character's own lines, which become "say it yourself" pauses
    expect(out).toEqual([
      { id: "cue1", text: "Lights up.", spoken: true },
      { id: "mine1", text: "To be or not to be", spoken: false },
      { id: "other1", text: "What is that?", spoken: true },
      { id: "mine2", text: "We are such stuff", spoken: false },
    ]);
  });

  it("filters by part", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ selectedPartIds: ["h2"] }));
    expect(out).toEqual([{ id: "mine2", text: "We are such stuff", spoken: false }]);
  });

  it("switching character flips which lines are pauses instead of spoken", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ characterId: "c2" }));
    expect(out.map((l) => [l.id, l.spoken])).toEqual([
      ["cue1", true],
      ["mine1", true],
      ["other1", false],
      ["mine2", true],
    ]);
  });

  it("onlyCueLines keeps my lines AND the line directly preceding them, only the cue spoken", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ onlyCueLines: true }));
    // cue1 directly precedes mine1; mine2 has h2 before it (a heading, not mine)
    expect(out).toEqual([
      { id: "cue1", text: "Lights up.", spoken: true },
      { id: "mine1", text: "To be or not to be", spoken: false },
      { id: "mine2", text: "We are such stuff", spoken: false },
    ]);
  });

  it("randomize returns a permutation of the same lines", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ randomize: true }));
    expect(out.map((l) => l.id).sort()).toEqual(["cue1", "mine1", "mine2", "other1"]);
  });
});

describe("hiddenLineIds", () => {
  it("returns my character's line ids only when hideMyLines is on", () => {
    expect(hiddenLineIds(LINES, base({ hideMyLines: true }))).toEqual(new Set(["mine1", "mine2"]));
    expect(hiddenLineIds(LINES, base()).size).toBe(0);
  });
});
