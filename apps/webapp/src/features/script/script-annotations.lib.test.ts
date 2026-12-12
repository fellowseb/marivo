import { describe, expect, it } from "vitest";
import {
  annotateRangesToHtml,
  annotationsByLine,
  charOffsetIn,
  escapeHtml,
  layoutBubbles,
  mergeRanges,
  rangesForLine,
  selectionToRange,
  sortAnnotationsByLineOrder,
  type ScriptAnnotation,
} from "./script-annotations.lib";

function ann(partial: Partial<ScriptAnnotation> & { lineId: string }): ScriptAnnotation {
  return {
    id: partial.id ?? `id-${partial.lineId}`,
    startChar: null,
    endChar: null,
    text: "note",
    authorId: 1,
    authorName: "author",
    createdDate: new Date("2026-12-10T10:00:00Z"),
    ...partial,
  };
}

describe("script-annotations.lib (#310)", () => {
  it("escapeHtml escapes markup", () => {
    expect(escapeHtml(`<b>&"x"</b>`)).toBe("&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;");
  });

  it("mergeRanges sorts and merges overlapping/adjacent", () => {
    expect(
      mergeRanges([
        { start: 10, end: 12 },
        { start: 0, end: 5 },
        { start: 4, end: 8 },
        { start: 20, end: 22 },
      ]),
    ).toEqual([
      { start: 0, end: 8 },
      { start: 10, end: 12 },
      { start: 20, end: 22 },
    ]);
  });

  it("annotateRangesToHtml wraps ranges in display:contents spans and escapes text", () => {
    const html = annotateRangesToHtml("Hello <brave> world", [{ start: 6, end: 13 }], "ann");
    expect(html).toBe(
      'Hello <span class="ann" style="display: contents">&lt;brave&gt;</span> world',
    );
  });

  it("annotateRangesToHtml clamps ranges to the text and drops empty ones", () => {
    expect(annotateRangesToHtml("abc", [{ start: 2, end: 99 }], "ann")).toBe(
      'ab<span class="ann" style="display: contents">c</span>',
    );
    expect(annotateRangesToHtml("abc", [{ start: 1, end: 1 }], "ann")).toBe("abc");
  });

  it("charOffsetIn counts text nodes and <br> as one char", () => {
    const div = document.createElement("div");
    div.innerHTML = "ab<br>cd";
    // "ab" text node = 0..2, br at 2, "cd" starts at 3
    const textNode = div.childNodes[0];
    const textNode2 = div.childNodes[2];
    expect(charOffsetIn(div, textNode, 1)).toBe(1);
    expect(charOffsetIn(div, textNode2, 0)).toBe(3);
    expect(charOffsetIn(div, textNode2, 2)).toBe(5);
    expect(charOffsetIn(div, div, 0)).toBe(0);
    // outside the container
    const other = document.createElement("span");
    expect(charOffsetIn(div, other, 0)).toBeNull();
  });

  it("charOffsetIn descends into highlight spans", () => {
    const div = document.createElement("div");
    div.innerHTML = 'ab<span style="display: contents">cd</span>ef';
    const spanText = div.childNodes[1].childNodes[0];
    expect(charOffsetIn(div, spanText, 1)).toBe(3); // a,b,c -> 3
  });

  it("selectionToRange maps a selection inside the container to offsets", () => {
    const div = document.createElement("div");
    div.innerHTML = "hello world";
    document.body.appendChild(div);
    const sel = document.getSelection();
    expect(sel).toBeTruthy();
    const range = document.createRange();
    range.setStart(div.childNodes[0], 6);
    range.setEnd(div.childNodes[0], 11);
    sel?.removeAllRanges();
    sel?.addRange(range);
    expect(selectionToRange(div, sel!)).toEqual({ start: 6, end: 11 });
    // reversed selection normalizes
    sel?.setBaseAndExtent(div.childNodes[0], 11, div.childNodes[0], 6);
    expect(selectionToRange(div, sel!)).toEqual({ start: 6, end: 11 });
    // collapsed -> null
    sel?.collapse(div.childNodes[0], 3);
    expect(selectionToRange(div, sel!)).toBeNull();
    div.remove();
  });

  it("annotationsByLine groups by line id", () => {
    const map = annotationsByLine([
      ann({ lineId: "l1" }),
      ann({ lineId: "l2" }),
      ann({ lineId: "l1", id: "x" }),
    ]);
    expect(map.get("l1")).toHaveLength(2);
    expect(map.get("l2")).toHaveLength(1);
  });

  it("sortAnnotationsByLineOrder orders by script line order then range start", () => {
    const sorted = sortAnnotationsByLineOrder(
      [
        ann({ lineId: "l2", startChar: 0, endChar: 3 }),
        ann({ lineId: "l1", startChar: 5, endChar: 9 }),
        ann({ lineId: "l1", startChar: 0, endChar: 2 }),
      ],
      ["l1", "l2"],
    );
    expect(sorted.map((a) => [a.lineId, a.startChar])).toEqual([
      ["l1", 0],
      ["l1", 5],
      ["l2", 0],
    ]);
  });

  it("rangesForLine keeps only ranged annotations and tags them with their id", () => {
    expect(
      rangesForLine([
        ann({ lineId: "l1" }),
        ann({ id: "a9", lineId: "l1", startChar: 2, endChar: 5 }),
      ]),
    ).toEqual([{ start: 2, end: 5, annotationId: "a9" }]);
    expect(rangesForLine(undefined)).toEqual([]);
  });

  it("annotateRangesToHtml emits data-annotation-id when the range carries one", () => {
    const html = annotateRangesToHtml("abcdef", [{ start: 1, end: 3, annotationId: "a9" }], "ann");
    expect(html).toBe(
      'a<span class="ann" data-annotation-id="a9" style="display: contents">bc</span>def',
    );
  });
});

describe("layoutBubbles (#310)", () => {
  it("keeps bubbles at their line top when they don't overlap", () => {
    const layout = layoutBubbles([
      { id: "a", lineTop: 100, height: 50 },
      { id: "b", lineTop: 300, height: 50 },
    ]);
    expect(layout.get("a")).toBe(100);
    expect(layout.get("b")).toBe(300);
  });

  it("pushes a bubble down when it would overlap the previous one", () => {
    const layout = layoutBubbles(
      [
        { id: "a", lineTop: 100, height: 80 },
        { id: "b", lineTop: 120, height: 40 },
        { id: "c", lineTop: 150, height: 40 },
      ],
      8,
    );
    expect(layout.get("a")).toBe(100);
    expect(layout.get("b")).toBe(188); // 100 + 80 + 8
    expect(layout.get("c")).toBe(236); // 188 + 40 + 8
  });

  it("sorts by line top regardless of input order", () => {
    const layout = layoutBubbles([
      { id: "b", lineTop: 500, height: 40 },
      { id: "a", lineTop: 100, height: 40 },
    ]);
    expect(layout.get("a")).toBe(100);
    expect(layout.get("b")).toBe(500);
  });
});
