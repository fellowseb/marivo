import { describe, it, expect } from "vitest";
import { vec, dist, polygonArea } from "./geometry.ts";
import { Sketch, type SketchEdge } from "./topology.ts";

function makeSketch(epsilon = 1e-6): { sketch: Sketch; ids: () => string[] } {
  let counter = 0;
  const generated: string[] = [];
  const sketch = new Sketch({
    epsilon,
    generateId: () => {
      const id = `generated-${counter++}`;
      generated.push(id);
      return id;
    },
  });
  return { sketch, ids: () => generated };
}

function addRect(sketch: Sketch, x: number, y: number, w: number, h: number, idPrefix: string) {
  sketch.addEdge(vec(x, y), vec(x + w, y), `${idPrefix}-bottom`);
  sketch.addEdge(vec(x + w, y), vec(x + w, y + h), `${idPrefix}-right`);
  sketch.addEdge(vec(x + w, y + h), vec(x, y + h), `${idPrefix}-top`);
  sketch.addEdge(vec(x, y + h), vec(x, y), `${idPrefix}-left`);
}

function edgeKey(e: SketchEdge): string {
  const pts = [
    { x: e.a.x, y: e.a.y },
    { x: e.b.x, y: e.b.y },
  ].sort((p, q) => p.x - q.x || p.y - q.y);
  return pts.map((p) => `${p.x},${p.y}`).join("|");
}

describe("Sketch.addEdge", () => {
  it("rejects degenerate edges", () => {
    const { sketch } = makeSketch(0.1);
    expect(sketch.addEdge(vec(0, 0), vec(0.05, 0))).toBeNull();
    expect(sketch.addEdge(vec(0, 0), vec(1, 0))?.id).toBeDefined();
  });

  it("removes and finds edges by id", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(1, 0), "e1");
    expect(sketch.getEdge("e1")).toBeDefined();
    expect(sketch.removeEdge("e1")).toBe(true);
    expect(sketch.removeEdge("e1")).toBe(false);
    expect(sketch.getEdge("e1")).toBeUndefined();
  });
});

describe("Sketch.resolve", () => {
  it("welds endpoints within epsilon", () => {
    const { sketch } = makeSketch(0.1);
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    sketch.addEdge(vec(10.05, 0.02), vec(10, 10), "e2");
    sketch.resolve();
    expect(sketch.vertices()).toHaveLength(3);
    const [e1, e2] = sketch.edges;
    expect(dist(e1.b, e2.a)).toBe(0);
  });

  it("splits crossing edges at their intersection", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "horizontal");
    sketch.addEdge(vec(5, -5), vec(5, 5), "vertical");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(4);
    const keys = sketch.edges.map(edgeKey);
    expect(keys).toContain("0,0|5,0");
    expect(keys).toContain("5,0|10,0");
    expect(keys).toContain("5,-5|5,0");
    expect(keys).toContain("5,0|5,5");
  });

  it("splits a T-junction", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "long");
    sketch.addEdge(vec(5, 0), vec(5, 5), "stem");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(3);
    expect(sketch.edges.filter((e) => e.a.y === 0 && e.b.y === 0)).toHaveLength(2);
  });

  it("merges collinear overlapping edges into a single edge (HomeByMe semantics)", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    sketch.addEdge(vec(5, 0), vec(15, 0), "e2");
    sketch.resolve();
    // Drawing over an existing collinear wall extends it: the union is one
    // edge, as in SketcherServices._computeNewConfigurationFromOverlapping.
    expect(sketch.edges).toHaveLength(1);
    expect(edgeKey(sketch.edges[0])).toBe("0,0|15,0");
    expect(["e1", "e2"]).toContain(sketch.edges[0].id);
  });

  it("merges collinear edges meeting at a degree-2 vertex", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(5, 0), "e1");
    sketch.addEdge(vec(5, 0), vec(10, 0), "e2");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(1);
    expect(sketch.edges[0].a).toEqual(vec(0, 0));
    expect(sketch.edges[0].b).toEqual(vec(10, 0));
  });

  it("does not merge collinear edges at a junction", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(5, 0), "e1");
    sketch.addEdge(vec(5, 0), vec(10, 0), "e2");
    sketch.addEdge(vec(5, 0), vec(5, 5), "e3");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(3);
  });

  it("removes duplicate edges", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    sketch.addEdge(vec(10, 0), vec(0, 0), "e2");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(1);
  });

  it("drops degenerate edges", () => {
    const { sketch } = makeSketch(0.5);
    sketch.addEdge(vec(0, 0), vec(0.1, 0), "tiny");
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(1);
    expect(sketch.edges[0].id).toBe("e1");
  });

  it("is idempotent", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.addEdge(vec(5, 0), vec(5, 10), "mid");
    sketch.resolve();
    const snapshot = JSON.stringify(sketch.edges);
    sketch.resolve();
    expect(JSON.stringify(sketch.edges)).toBe(snapshot);
  });

  it("keeps ids of untouched edges", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.resolve();
    const ids = sketch.edges.map((e) => e.id).sort();
    expect(ids).toEqual(["r-bottom", "r-left", "r-right", "r-top"]);
  });

  it("gives the original id to the longest half when splitting", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "wall");
    sketch.addEdge(vec(8, 0), vec(8, 5), "stem");
    sketch.resolve();
    const horizontal = sketch.edges.filter((e) => e.a.y === 0 && e.b.y === 0);
    expect(horizontal).toHaveLength(2);
    const long = horizontal.find((e) => dist(e.a, e.b) === 8);
    const short = horizontal.find((e) => dist(e.a, e.b) === 2);
    expect(long?.id).toBe("wall");
    expect(short?.id).not.toBe("wall");
    expect(sketch.getEdge("stem")).toBeDefined();
  });

  it("lets a merged edge inherit the id of the longest overlapping original", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(8, 0), "long-original");
    sketch.addEdge(vec(8, 0), vec(10, 0), "short-original");
    sketch.resolve();
    expect(sketch.edges).toHaveLength(1);
    expect(sketch.edges[0].id).toBe("long-original");
  });
});

describe("Sketch.moveVertex", () => {
  it("moves every endpoint welded to the vertex", () => {
    const { sketch } = makeSketch(0.1);
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    sketch.addEdge(vec(10, 0), vec(10, 10), "e2");
    sketch.addEdge(vec(20, 20), vec(30, 30), "e3");
    const moved = sketch.moveVertex(vec(10.02, 0.01), vec(12, 2));
    expect(moved).toBe(2);
    expect(sketch.getEdge("e1")?.b).toEqual(vec(12, 2));
    expect(sketch.getEdge("e2")?.a).toEqual(vec(12, 2));
    expect(sketch.getEdge("e3")?.a).toEqual(vec(20, 20));
  });

  it("stretches a room when a corner is dragged", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.resolve();
    sketch.moveVertex(vec(10, 10), vec(14, 10));
    sketch.resolve();
    // The two walls adjacent to the dragged corner follow it: the right
    // wall rotates into a diagonal, the top wall stretches. The room
    // becomes the trapezoid (0,0) (10,0) (14,10) (0,10).
    expect(sketch.getEdge("r-right")?.b).toEqual(vec(14, 10));
    expect(sketch.getEdge("r-top")?.a).toEqual(vec(14, 10));
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(1);
    expect(polygonArea(faces[0].polygon)).toBeCloseTo(120);
  });
});

describe("Sketch.findFaces", () => {
  it("returns no face for an empty sketch", () => {
    const { sketch } = makeSketch();
    expect(sketch.findFaces()).toEqual([]);
  });

  it("returns no face for a single open wall", () => {
    const { sketch } = makeSketch();
    sketch.addEdge(vec(0, 0), vec(10, 0), "e1");
    expect(sketch.findFaces()).toEqual([]);
  });

  it("detects a single rectangular room", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(1);
    expect(faces[0].area).toBeCloseTo(100);
    expect(faces[0].polygon).toHaveLength(4);
    expect(faces[0].edgeIds).toHaveLength(4);
    expect(new Set(faces[0].edgeIds)).toEqual(new Set(["r-bottom", "r-right", "r-top", "r-left"]));
  });

  it("detects two rooms sharing a wall", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.addEdge(vec(5, 0), vec(5, 10), "divider");
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(2);
    const areas = faces.map((f) => f.area).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(50);
    expect(areas[1]).toBeCloseTo(50);
    for (const face of faces) {
      expect(face.edgeIds).toContain("divider");
    }
  });

  it("ignores dangling walls attached to a room", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.addEdge(vec(10, 5), vec(20, 5), "dangling");
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(1);
    expect(faces[0].area).toBeCloseTo(100);
  });

  it("detects four rooms around a cross junction", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    sketch.addEdge(vec(5, 0), vec(5, 10), "v");
    sketch.addEdge(vec(0, 5), vec(10, 5), "h");
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(4);
    for (const face of faces) {
      expect(face.area).toBeCloseTo(25);
    }
  });

  it("handles separate disconnected rooms", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "a");
    addRect(sketch, 20, 0, 10, 10, "b");
    const faces = sketch.findFaces();
    expect(faces).toHaveLength(2);
  });

  it("reports boundary edge ids matching the polygon order", () => {
    const { sketch } = makeSketch();
    addRect(sketch, 0, 0, 10, 10, "r");
    const [face] = sketch.findFaces();
    for (let i = 0; i < face.polygon.length; i++) {
      const from = face.polygon[i];
      const to = face.polygon[(i + 1) % face.polygon.length];
      const edge = sketch.edges.find((e: SketchEdge) => e.id === face.edgeIds[i]);
      expect(edge).toBeDefined();
      const matches =
        (dist(edge!.a, from) < 1e-9 && dist(edge!.b, to) < 1e-9) ||
        (dist(edge!.a, to) < 1e-9 && dist(edge!.b, from) < 1e-9);
      expect(matches).toBe(true);
    }
  });
});
