import { describe, expect, it } from "vitest";
import {
  breadcrumbForLine,
  outlineItemPrefix,
  type BreadcrumbOutlineEntry,
} from "./blocking-script-breadcrumb.lib";

// Title(0) > Act I(1) > Scene 1(2) > Scene 2(2) > Act II(1) > Scene 3(2)
const linesOrder = ["t", "a1", "s1", "l1", "l2", "s2", "l3", "a2", "s3", "l4"];
const outline: BreadcrumbOutlineEntry[] = [
  { lineId: "t", heading: "Othello", headingLevel: 0 },
  { lineId: "a1", heading: "Act I", headingLevel: 1 },
  { lineId: "s1", heading: "Scene 1", headingLevel: 2 },
  { lineId: "s2", heading: "Scene 2", headingLevel: 2 },
  { lineId: "a2", heading: "Act II", headingLevel: 1 },
  { lineId: "s3", heading: "Scene 3", headingLevel: 2 },
];

describe("breadcrumbForLine (#312)", () => {
  it("returns the closest heading chain up to the root, skipping the title (level 0)", () => {
    expect(breadcrumbForLine(outline, linesOrder, "l2").map((h) => h.heading)).toEqual([
      "Act I",
      "Scene 1",
    ]);
    expect(breadcrumbForLine(outline, linesOrder, "l4").map((h) => h.heading)).toEqual([
      "Act II",
      "Scene 3",
    ]);
  });

  it("handles deeper nesting: only strictly-smaller-level ancestors are kept", () => {
    const deep: BreadcrumbOutlineEntry[] = [
      { lineId: "t", heading: "Title", headingLevel: 0 },
      { lineId: "a", heading: "Act", headingLevel: 1 },
      { lineId: "s", heading: "Scene", headingLevel: 2 },
      { lineId: "sub", heading: "Sub", headingLevel: 3 },
    ];
    const order = ["t", "a", "s", "sub", "x"];
    expect(breadcrumbForLine(deep, order, "x").map((h) => h.heading)).toEqual([
      "Act",
      "Scene",
      "Sub",
    ]);
  });

  it("returns empty when only the title heading is above the line", () => {
    const order = ["t", "x"]; // x sits directly under the title
    expect(breadcrumbForLine(outline, order, "x")).toEqual([]);
    expect(breadcrumbForLine(outline, linesOrder, "t")).toEqual([]); // the title line itself
  });

  it("returns empty for null/unknown lines", () => {
    expect(breadcrumbForLine(outline, linesOrder, null)).toEqual([]);
    expect(breadcrumbForLine(outline, linesOrder, "nope")).toEqual([]);
  });

  it("a heading line breadcrumbs from the headings above it (closest one included)", () => {
    // s2 (Scene 2): the closest heading above it is s1 (Scene 1)
    expect(breadcrumbForLine(outline, linesOrder, "s2").map((h) => h.heading)).toEqual([
      "Act I",
      "Scene 1",
    ]);
  });
});

describe("outlineItemPrefix", () => {
  it("matches the Navigate panel tree glyphs", () => {
    expect(outlineItemPrefix(0, false)).toBe("");
    expect(outlineItemPrefix(1, false)).toBe("├─ ");
    expect(outlineItemPrefix(2, true)).toBe("└── ");
  });
});
