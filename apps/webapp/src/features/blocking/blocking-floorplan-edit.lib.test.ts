import { describe, expect, it } from "vitest";
import type { BackgroundElement } from "./stage-plan.models";
import {
  distToSegmentMm,
  elementPoints,
  hitElement,
  hitPointIndex,
  isWallLike,
  makeEdgeElement,
  makeSeatElement,
  moveElementPoint,
  rectToPathElement,
  SEPARATOR_ROLE,
  splitElement,
  translateElement,
} from "./blocking-floorplan-edit.lib";
import { ARMCHAIR_SIZE_MM } from "./stage-state.lib";

const wallRect: BackgroundElement = {
  id: "w1",
  semantics: { type: "wall" },
  geometry: { kind: "rect", xMm: 0, yMm: 0, widthMm: 4000, heightMm: 100 },
};

const wallPath: BackgroundElement = {
  id: "w2",
  semantics: { type: "wall" },
  geometry: {
    kind: "path",
    points: [
      { xMm: 0, yMm: 0 },
      { xMm: 3000, yMm: 0 },
    ],
  },
};

const separator: BackgroundElement = {
  id: "s1",
  semantics: { type: "generic" },
  style: { role: SEPARATOR_ROLE },
  geometry: {
    kind: "path",
    points: [
      { xMm: 0, yMm: 0 },
      { xMm: 0, yMm: 2000 },
    ],
  },
};

describe("blocking-floorplan-edit.lib (#308)", () => {
  it("elementPoints: rect corners clockwise, path points, null for image", () => {
    expect(elementPoints(wallRect)).toEqual([
      { xMm: 0, yMm: 0 },
      { xMm: 4000, yMm: 0 },
      { xMm: 4000, yMm: 100 },
      { xMm: 0, yMm: 100 },
    ]);
    expect(elementPoints(wallPath)).toEqual([
      { xMm: 0, yMm: 0 },
      { xMm: 3000, yMm: 0 },
    ]);
    const img: BackgroundElement = {
      id: "i1",
      semantics: { type: "generic" },
      geometry: { kind: "image", srcUri: "x", xMm: 0, yMm: 0, widthMm: 10, heightMm: 10 },
    };
    expect(elementPoints(img)).toBeNull();
  });

  it("rectToPathElement converts only rects and keeps id/semantics/style", () => {
    const p = rectToPathElement(wallRect);
    expect(p.geometry.kind).toBe("path");
    expect(p.id).toBe("w1");
    expect(p.semantics).toEqual({ type: "wall" });
    expect(rectToPathElement(wallPath)).toBe(wallPath); // unchanged
  });

  it("translateElement moves rects and paths by delta", () => {
    const r = translateElement(wallRect, 100, 50);
    expect(r.geometry).toMatchObject({ xMm: 100, yMm: 50 });
    const p = translateElement(wallPath, 100, 50);
    expect(p.geometry.kind).toBe("path");
    if (p.geometry.kind === "path") {
      expect(p.geometry.points).toEqual([
        { xMm: 100, yMm: 50 },
        { xMm: 3100, yMm: 50 },
      ]);
    }
  });

  it("moveElementPoint on a path replaces just that node", () => {
    const p = moveElementPoint(wallPath, 1, { xMm: 3000, yMm: 500 });
    if (p.geometry.kind === "path") {
      expect(p.geometry.points[1]).toEqual({ xMm: 3000, yMm: 500 });
      expect(p.geometry.points[0]).toEqual({ xMm: 0, yMm: 0 });
    }
  });

  it("moveElementPoint on a rect converts it to a path and moves the corner", () => {
    const p = moveElementPoint(wallRect, 2, { xMm: 5000, yMm: 300 });
    expect(p.geometry.kind).toBe("path");
    if (p.geometry.kind === "path") {
      expect(p.geometry.points[2]).toEqual({ xMm: 5000, yMm: 300 });
      expect(p.geometry.points).toHaveLength(4);
    }
  });

  it("splitElement inserts a midpoint node on the longest edge of a path", () => {
    const multi: BackgroundElement = {
      id: "w3",
      semantics: { type: "wall" },
      geometry: {
        kind: "path",
        points: [
          { xMm: 0, yMm: 0 },
          { xMm: 1000, yMm: 0 },
          { xMm: 1000, yMm: 5000 },
        ],
      },
    };
    const s = splitElement(multi);
    expect(s.geometry.kind).toBe("path");
    if (s.geometry.kind === "path") {
      expect(s.geometry.points).toEqual([
        { xMm: 0, yMm: 0 },
        { xMm: 1000, yMm: 0 },
        { xMm: 1000, yMm: 2500 },
        { xMm: 1000, yMm: 5000 },
      ]);
    }
  });

  it("splitElement on a rect treats it as a closed loop and splits the longest side", () => {
    const s = splitElement(wallRect); // 4000x100 -> longest side is the 4000 top/bottom edge
    expect(s.geometry.kind).toBe("path");
    if (s.geometry.kind === "path") {
      expect(s.geometry.points).toHaveLength(5);
      expect(s.geometry.points[1]).toEqual({ xMm: 2000, yMm: 0 });
    }
  });

  it("hitElement: rect bounds with tolerance, path by segment distance", () => {
    expect(hitElement(wallRect, { xMm: 2000, yMm: 50 }, 100)).toBe(true);
    expect(hitElement(wallRect, { xMm: 2000, yMm: 500 }, 100)).toBe(false);
    expect(hitElement(wallPath, { xMm: 1500, yMm: 80 }, 100)).toBe(true);
    expect(hitElement(wallPath, { xMm: 1500, yMm: 500 }, 100)).toBe(false);
  });

  it("hitPointIndex finds the nearest node within tolerance", () => {
    expect(hitPointIndex(wallPath, { xMm: 20, yMm: 10 }, 200)).toBe(0);
    expect(hitPointIndex(wallPath, { xMm: 2990, yMm: 0 }, 200)).toBe(1);
    expect(hitPointIndex(wallPath, { xMm: 1500, yMm: 0 }, 200)).toBeNull();
    expect(hitPointIndex(wallRect, { xMm: 4010, yMm: 110 }, 200)).toBe(2);
  });

  it("distToSegmentMm: point on segment, endpoint, perpendicular", () => {
    const a = { xMm: 0, yMm: 0 };
    const b = { xMm: 1000, yMm: 0 };
    expect(distToSegmentMm({ xMm: 500, yMm: 0 }, a, b)).toBe(0);
    expect(distToSegmentMm({ xMm: 500, yMm: 300 }, a, b)).toBe(300);
    expect(distToSegmentMm({ xMm: -400, yMm: 0 }, a, b)).toBe(400); // clamps to endpoint
  });

  it("isWallLike: structural walls and room separators only", () => {
    expect(isWallLike(wallRect)).toBe(true);
    expect(isWallLike(separator)).toBe(true);
    const seat: BackgroundElement = {
      id: "seat",
      semantics: { type: "seat" },
      style: { role: "armchair" },
      geometry: { kind: "rect", xMm: 0, yMm: 0, widthMm: 600, heightMm: 450 },
    };
    expect(isWallLike(seat)).toBe(false);
  });

  it("makeEdgeElement: wall vs separator semantics/style", () => {
    const pts = [
      { xMm: 0, yMm: 0 },
      { xMm: 100, yMm: 0 },
    ];
    const w = makeEdgeElement("e1", pts, "wall");
    expect(w.semantics).toEqual({ type: "wall" });
    expect(w.style).toBeUndefined();
    expect(w.geometry.kind).toBe("path");
    const s = makeEdgeElement("e2", pts, "separator");
    expect(s.semantics).toEqual({ type: "generic" });
    expect(s.style).toEqual({ role: SEPARATOR_ROLE });
  });

  it("makeSeatElement centers the armchair on the click point", () => {
    const seat = makeSeatElement("seat-1", { xMm: 5000, yMm: 3000 });
    expect(seat.semantics).toEqual({ type: "seat" });
    expect(seat.style).toEqual({ role: "armchair" });
    expect(seat.geometry).toEqual({
      kind: "rect",
      xMm: 5000 - ARMCHAIR_SIZE_MM.width / 2,
      yMm: 3000 - ARMCHAIR_SIZE_MM.height / 2,
      widthMm: ARMCHAIR_SIZE_MM.width,
      heightMm: ARMCHAIR_SIZE_MM.height,
    });
  });
});
