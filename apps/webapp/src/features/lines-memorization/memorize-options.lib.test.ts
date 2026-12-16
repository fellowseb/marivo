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
  { lineId: "h1", heading: "Act I", headingLevel: 1 },
  { lineId: "hs1", heading: "Scene 1", headingLevel: 2 },
  { lineId: "h2", heading: "Act II", headingLevel: 1 },
];

// Title (level 0, never announced) > Act I > Scene 1: stage direction,
// other cue, my line, other cue — Act II: my line, other cue (not before a mine)
const LINES: MemorizeLineInput[] = [
  { id: "t0", type: "heading", text: "The Play", characters: [], headingLevel: 0 },
  { id: "h1", type: "heading", text: "Act I", characters: [], headingLevel: 1 },
  { id: "dir1", type: "freetext", text: "Lights up.", characters: [], headingLevel: undefined },
  { id: "hs1", type: "heading", text: "Scene 1", characters: [], headingLevel: 2 },
  {
    id: "other0",
    type: "chartext",
    text: "Enter the servant.",
    characters: ["c2"],
    headingLevel: undefined,
  },
  {
    id: "mine1",
    type: "chartext",
    text: "To be or not to be",
    characters: ["c1"],
    headingLevel: undefined,
  },
  {
    id: "other1",
    type: "chartext",
    text: "What is that?",
    characters: ["c2"],
    headingLevel: undefined,
  },
  { id: "h2", type: "heading", text: "Act II", characters: [], headingLevel: 1 },
  {
    id: "mine2",
    type: "chartext",
    text: "We are such stuff",
    characters: ["c1"],
    headingLevel: undefined,
  },
  {
    id: "other2",
    type: "chartext",
    text: "Exit, pursued by a bear.",
    characters: ["c2"],
    headingLevel: undefined,
  },
];

const base = (over: Partial<MemorizeOptions> = {}): MemorizeOptions => ({
  ...defaultMemorizeOptions(OUTLINE, "c1"),
  ...over,
});

describe("selectMemorizeLines", () => {
  it("by default includes only CUE lines (chartext) of the selected parts — never headings or free text", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base());
    // dir1 (freetext) and the headings are excluded; every character's cue
    // lines are read aloud EXCEPT the selected character's own lines, which
    // become "say it yourself" pauses. Section changes are announced with
    // the heading path (Title excluded): "Act I Scene 1", then "Act II"
    expect(out).toEqual([
      { id: "other0", text: "Act I Scene 1", spoken: true, announce: true },
      { id: "other0", text: "Enter the servant.", spoken: true },
      { id: "mine1", text: "To be or not to be", spoken: false },
      { id: "other1", text: "What is that?", spoken: true },
      { id: "mine2", text: "Act II", spoken: true, announce: true },
      { id: "mine2", text: "We are such stuff", spoken: false },
      { id: "other2", text: "Exit, pursued by a bear.", spoken: true },
    ]);
  });

  it("filters by part (announcement included for the part's first line)", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ selectedPartIds: ["h2"] }));
    expect(out).toEqual([
      { id: "mine2", text: "Act II", spoken: true, announce: true },
      { id: "mine2", text: "We are such stuff", spoken: false },
      { id: "other2", text: "Exit, pursued by a bear.", spoken: true },
    ]);
  });

  it("switching character flips which lines are pauses instead of spoken", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ characterId: "c2" }));
    const nonAnnounce = out.filter((l) => !l.announce);
    expect(nonAnnounce.map((l) => [l.id, l.spoken])).toEqual([
      ["other0", false],
      ["mine1", true],
      ["other1", false],
      ["mine2", true],
      ["other2", false],
    ]);
  });

  it("onlyCueLines keeps my lines AND the cue line directly preceding them (over cue lines only)", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ onlyCueLines: true }));
    // other0 precedes mine1; other1 precedes mine2; other2 precedes nothing
    // mine; dir1 is free text and is never a cue
    expect(out).toEqual([
      { id: "other0", text: "Act I Scene 1", spoken: true, announce: true },
      { id: "other0", text: "Enter the servant.", spoken: true },
      { id: "mine1", text: "To be or not to be", spoken: false },
      { id: "other1", text: "What is that?", spoken: true },
      { id: "mine2", text: "Act II", spoken: true, announce: true },
      { id: "mine2", text: "We are such stuff", spoken: false },
    ]);
  });

  it("randomize returns a permutation of the same lines, WITHOUT announcements", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ randomize: true }));
    expect(out.every((l) => !l.announce)).toBe(true);
    expect(out.map((l) => l.id).sort()).toEqual(["mine1", "mine2", "other0", "other1", "other2"]);
  });

  it("randomize + onlyCueLines shuffles PAIRS {cue, mine} keeping each pair in sequence", () => {
    const out = selectMemorizeLines(LINES, OUTLINE, base({ randomize: true, onlyCueLines: true }));
    // in shuffled mode the pair's cue line plays the announcement role, so no
    // heading-path announcements are inserted
    expect(out.every((l) => !l.announce)).toBe(true);
    // same 4 lines, but every "mine" (spoken=false) must stay immediately
    // preceded by its cue line (spoken=true): pairs are [other0,mine1] and
    // [other1,mine2], possibly swapped
    expect(out.map((l) => l.id).sort()).toEqual(["mine1", "mine2", "other0", "other1"]);
    for (let i = 0; i < out.length; i++) {
      if (out[i].spoken === false) {
        expect(i).toBeGreaterThan(0);
        expect(out[i - 1].spoken).toBe(true);
      }
    }
    const pairs = out.map((l) => l.id).join(",");
    expect(["other0,mine1,other1,mine2", "other1,mine2,other0,mine1"]).toContain(pairs);
  });
});

describe("hiddenLineIds", () => {
  it("returns my character's line ids only when hideMyLines is on", () => {
    expect(hiddenLineIds(LINES, base({ hideMyLines: true }))).toEqual(new Set(["mine1", "mine2"]));
    expect(hiddenLineIds(LINES, base()).size).toBe(0);
  });
});
