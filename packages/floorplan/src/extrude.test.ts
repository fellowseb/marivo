import { describe, expect, it } from "vitest";
import { Floorplan } from "./floorplan.ts";
import { vec } from "./geometry.ts";
import {
  DEFAULT_WALL_HEIGHT_MM,
  boxPrism,
  conePrism,
  cylinderPrism,
  extrudeScene,
  floorMarking,
  occludedWallIds,
  roomToFloor,
  wallToPrism,
  type Vec3,
} from "./extrude.ts";

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const centroid = (points: Vec3[]): Vec3 => ({
  x: points.reduce((s, p) => s + p.x, 0) / points.length,
  y: points.reduce((s, p) => s + p.y, 0) / points.length,
  z: points.reduce((s, p) => s + p.z, 0) / points.length,
});

describe("wallToPrism (#330 phase 4)", () => {
  const wall = { id: "w1", a: vec(0, 0), b: vec(1000, 0), thickness: 100, height: 2000 };

  it("builds 6 faces with outward normals around the center-line", () => {
    const faces = wallToPrism(wall);
    expect(faces).toHaveLength(6);
    const center = centroid(faces.flatMap((f) => f.vertices));
    for (const f of faces) {
      // every normal points away from the box center
      expect(dot(f.normal, sub(centroid(f.vertices), center))).toBeGreaterThan(0);
      expect(Math.hypot(f.normal.x, f.normal.y, f.normal.z)).toBeCloseTo(1, 6);
      expect(f.id).toBe("w1");
    }
    const top = faces.find((f) => f.kind === "wall-top")!;
    expect(top.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(top.vertices.every((v) => v.z === 2000)).toBe(true);
    const bottom = faces.find((f) => f.kind === "wall-bottom")!;
    expect(bottom.normal).toEqual({ x: 0, y: 0, z: -1 });
    // thickness spans y in [-50, 50] around the center-line y = 0
    const ys = faces.flatMap((f) => f.vertices.map((v) => v.y));
    expect(Math.min(...ys)).toBe(-50);
    expect(Math.max(...ys)).toBe(50);
    // no extension: x spans exactly the center-line endpoints
    const xs = faces.flatMap((f) => f.vertices.map((v) => v.x));
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(1000);
  });

  it("extends the center-line at each end when asked (corner joint filling)", () => {
    const faces = wallToPrism(wall, { extendA: 50, extendB: 50 });
    const xs = faces.flatMap((f) => f.vertices.map((v) => v.x));
    expect(Math.min(...xs)).toBe(-50);
    expect(Math.max(...xs)).toBe(1050);
  });

  it("uses the default height when the wall carries none", () => {
    const faces = wallToPrism({ ...wall, height: undefined });
    const top = faces.find((f) => f.kind === "wall-top")!;
    expect(top.vertices.every((v) => v.z === DEFAULT_WALL_HEIGHT_MM)).toBe(true);
  });

  it("skips degenerate walls", () => {
    expect(wallToPrism({ id: "w", a: vec(5, 5), b: vec(5, 5), thickness: 100 })).toEqual([]);
  });
});

describe("roomToFloor", () => {
  it("flattens the polygon at z = 0 with an up normal, CCW from above", () => {
    const floor = roomToFloor({
      id: "r1",
      polygon: [vec(0, 0), vec(0, 1000), vec(1000, 1000), vec(1000, 0)], // clockwise
      area: 1_000_000,
      centroid: vec(500, 500),
      wallIds: [],
    });
    expect(floor.kind).toBe("room-floor");
    expect(floor.id).toBe("r1");
    expect(floor.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(floor.vertices.every((v) => v.z === 0)).toBe(true);
    // reversed to counter-clockwise: signed area positive
    const pts = floor.vertices;
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      area += p.x * q.y - q.x * p.y;
    }
    expect(area).toBeGreaterThan(0);
  });
});

describe("extrudeScene", () => {
  it("extends shared wall ends by half thickness and keeps free ends flush", () => {
    const fp = new Floorplan({ epsilon: 1 });
    fp.addWall(vec(0, 0), vec(1000, 0), { thickness: 100, height: 2000 });
    fp.addWall(vec(1000, 0), vec(1000, 1000), { thickness: 100, height: 2000 });
    fp.addWall(vec(500, 500), vec(800, 500), { thickness: 100, height: 2000 }); // free-standing
    const faces = extrudeScene(fp);
    const wallFaces = faces.filter((f) => f.kind !== "room-floor");
    expect(wallFaces.length).toBe(18); // 3 walls x 6 faces

    const xs = wallFaces.flatMap((f) => f.vertices.map((v) => v.x));
    const ys = wallFaces.flatMap((f) => f.vertices.map((v) => v.y));
    // wall 1 (y=0) extends to x=1050 at its shared end; wall 2 (x=1000) starts at y=-50
    expect(Math.max(...xs)).toBe(1050);
    expect(Math.min(...ys)).toBe(-50);
    // the free-standing wall keeps flush ends: x in [500, 800], y in [450, 550]
    const free = wallFaces.filter((f) => f.vertices.every((v) => v.y >= 450 && v.y <= 550));
    const freeXs = free.flatMap((f) => f.vertices.map((v) => v.x));
    expect(Math.min(...freeXs)).toBe(500);
    expect(Math.max(...freeXs)).toBe(800);
  });

  it("includes room floors with their room ids", () => {
    const fp = new Floorplan({ epsilon: 1 });
    fp.addWall(vec(0, 0), vec(1000, 0), { thickness: 100 });
    fp.addWall(vec(1000, 0), vec(1000, 1000), { thickness: 100 });
    fp.addWall(vec(1000, 1000), vec(0, 1000), { thickness: 100 });
    fp.addWall(vec(0, 1000), vec(0, 0), { thickness: 100 });
    const faces = extrudeScene(fp);
    const floors = faces.filter((f) => f.kind === "room-floor");
    expect(floors).toHaveLength(1);
    expect(floors[0].vertices).toHaveLength(4);
    expect(floors[0].normal).toEqual({ x: 0, y: 0, z: 1 });
    // the floor id matches a derived room id
    expect(fp.getRooms().map((r) => r.id)).toContain(floors[0].id);
  });
});

describe("floorMarking (#330 phase 4)", () => {
  it("builds a flat quad along the segment, elevated above the floor", () => {
    const m = floorMarking("m1", vec(0, 0), vec(1000, 0), 50);
    expect(m.kind).toBe("floor-marking");
    expect(m.id).toBe("m1");
    expect(m.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(m.vertices).toHaveLength(4);
    expect(m.vertices.every((v) => v.z === 5)).toBe(true);
    // 50mm wide across the segment (y), 1000mm long along it (x)
    const xs = m.vertices.map((v) => v.x);
    const ys = m.vertices.map((v) => v.y);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(1000);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(50, 6);
    // counter-clockwise seen from above, like room floors
    let area = 0;
    for (let i = 0; i < 4; i++) {
      const p = m.vertices[i];
      const q = m.vertices[(i + 1) % 4];
      area += p.x * q.y - q.x * p.y;
    }
    expect(area).toBeGreaterThan(0);
  });

  it("honours a custom elevation", () => {
    const m = floorMarking("m2", vec(0, 0), vec(0, 1000), 50, 12);
    expect(m.vertices.every((v) => v.z === 12)).toBe(true);
  });
});

describe("extrudeScene includeWall (#330 phase 4)", () => {
  it("skips filtered walls but keeps room floors", () => {
    const fp = new Floorplan({ epsilon: 1 });
    fp.addWall(vec(0, 0), vec(1000, 0), { thickness: 100 });
    fp.addWall(vec(1000, 0), vec(1000, 1000), { thickness: 100 });
    fp.addWall(vec(1000, 1000), vec(0, 1000), { thickness: 100 });
    const skipped = fp.addWall(vec(0, 1000), vec(0, 0), { thickness: 100 })!;
    const faces = extrudeScene(fp, { includeWall: (w) => w.id !== skipped.id });
    expect(faces.filter((f) => f.kind.startsWith("wall"))).toHaveLength(18); // 3 x 6
    expect(faces.filter((f) => f.kind === "room-floor")).toHaveLength(1);
    expect(faces.some((f) => f.id === skipped.id)).toBe(false);
  });
});

describe("occludedWallIds (#330 phase 4 dollhouse cutaway)", () => {
  const square = (idPrefix = "") =>
    Floorplan.fromJSON(
      {
        version: 1,
        rooms: [],
        walls: [
          { id: `${idPrefix}w-minY`, a: vec(0, 0), b: vec(4000, 0), thickness: 100, height: 2500 },
          {
            id: `${idPrefix}w-maxX`,
            a: vec(4000, 0),
            b: vec(4000, 3000),
            thickness: 100,
            height: 2500,
          },
          {
            id: `${idPrefix}w-maxY`,
            a: vec(4000, 3000),
            b: vec(0, 3000),
            thickness: 100,
            height: 2500,
          },
          { id: `${idPrefix}w-minX`, a: vec(0, 3000), b: vec(0, 0), thickness: 100, height: 2500 },
        ],
      },
      { epsilon: 1 },
    );

  it("hides the walls between the camera and the room, keeps the far ones", () => {
    const fp = square();
    // sanity: the four walls close one derived room
    expect(fp.getRooms()).toHaveLength(1);
    const hidden = occludedWallIds(fp, { viewDir: { x: 1, y: 1, z: 1 } });
    // camera at +x+y: the max-x and max-y walls stand in front of the room
    expect([...hidden].sort()).toEqual(["w-maxX", "w-maxY"]);
  });

  it("hides nothing for a top-down view", () => {
    const hidden = occludedWallIds(square(), { viewDir: { x: 0, y: 0, z: 1 } });
    expect(hidden.size).toBe(0);
  });

  it("keeps an interior wall bounded by rooms on both sides", () => {
    const fp = Floorplan.fromJSON(
      {
        version: 1,
        rooms: [],
        walls: [
          // room A: x in [0, 4000]
          { id: "a-minY", a: vec(0, 0), b: vec(4000, 0), thickness: 100, height: 2500 },
          { id: "shared", a: vec(4000, 0), b: vec(4000, 3000), thickness: 100, height: 2500 },
          { id: "a-maxY", a: vec(4000, 3000), b: vec(0, 3000), thickness: 100, height: 2500 },
          { id: "a-minX", a: vec(0, 3000), b: vec(0, 0), thickness: 100, height: 2500 },
          // room B: x in [4000, 8000]
          { id: "b-minY", a: vec(4000, 0), b: vec(8000, 0), thickness: 100, height: 2500 },
          { id: "b-maxX", a: vec(8000, 0), b: vec(8000, 3000), thickness: 100, height: 2500 },
          { id: "b-maxY", a: vec(8000, 3000), b: vec(4000, 3000), thickness: 100, height: 2500 },
        ],
      },
      { epsilon: 1 },
    );
    expect(fp.getRooms()).toHaveLength(2);
    const hidden = occludedWallIds(fp, { viewDir: { x: 1, y: 1, z: 1 } });
    // the shared wall has room B on the camera side -> kept
    expect(hidden.has("shared")).toBe(false);
    // the near exterior walls of both rooms are hidden
    expect(hidden.has("b-maxX")).toBe(true);
    expect(hidden.has("a-maxY")).toBe(true);
    expect(hidden.has("b-maxY")).toBe(true);
    // far walls stay as backdrop
    expect(hidden.has("a-minY")).toBe(false);
    expect(hidden.has("a-minX")).toBe(false);
    expect(hidden.has("b-minY")).toBe(false);
  });

  it("hides a freestanding wall that blocks the sight line to an occludee", () => {
    // single wall along y at x=0, no derived room
    const fp = Floorplan.fromJSON(
      {
        version: 1,
        rooms: [],
        walls: [{ id: "free", a: vec(0, 0), b: vec(0, 1000), thickness: 100, height: 2500 }],
      },
      { epsilon: 1 },
    );
    expect(fp.getRooms()).toHaveLength(0);
    const viewDir = { x: 1, y: 1, z: 1 };
    // occludee 500mm behind the wall (camera side is +x+y): sight line from
    // z=1000 crosses the wall at ~707mm -> height 1500 < 2500 -> hidden
    const near = occludedWallIds(fp, {
      viewDir,
      occludees: [{ x: -500, y: 400, z: 1000 }],
    });
    expect(near.has("free")).toBe(true);
    // same occludee much farther away: the sight line passes over the wall
    const far = occludedWallIds(fp, {
      viewDir,
      occludees: [{ x: -3000, y: 400, z: 1000 }],
    });
    expect(far.has("free")).toBe(false);
    // occludee on the camera side of the wall: wall is behind it -> kept
    const front = occludedWallIds(fp, {
      viewDir,
      occludees: [{ x: 500, y: 400, z: 1000 }],
    });
    expect(front.has("free")).toBe(false);
  });

  it("ignores walls excluded via includeWall", () => {
    const fp = Floorplan.fromJSON(
      {
        version: 1,
        rooms: [],
        walls: [{ id: "free", a: vec(0, 0), b: vec(0, 1000), thickness: 100, height: 2500 }],
      },
      { epsilon: 1 },
    );
    const hidden = occludedWallIds(fp, {
      viewDir: { x: 1, y: 1, z: 1 },
      occludees: [{ x: -500, y: 400, z: 1000 }],
      includeWall: () => false,
    });
    expect(hidden.size).toBe(0);
  });
});

describe("conePrism (#330 phase 5)", () => {
  it("builds an apex-up cone: base at z0 pointing down, sides up to the apex", () => {
    const faces = conePrism({
      id: "c1",
      cx: 0,
      cy: 0,
      radius: 300,
      height: 1000,
      sides: 8,
      apex: "up",
    });
    expect(faces).toHaveLength(9); // 1 base + 8 sides
    const base = faces.find((f) => f.kind === "object-bottom")!;
    expect(base.normal.x).toBeCloseTo(0, 6);
    expect(base.normal.y).toBeCloseTo(0, 6);
    expect(base.normal.z).toBeCloseTo(-1, 6);
    expect(base.vertices.every((v) => v.z === 0)).toBe(true);
    const sides = faces.filter((f) => f.kind === "object-side");
    expect(sides).toHaveLength(8);
    for (const f of sides) {
      // every side triangle touches the apex
      expect(f.vertices.some((v) => v.x === 0 && v.y === 0 && v.z === 1000)).toBe(true);
    }
  });

  it("builds an inverted cone: apex at z0, base ring on top pointing up", () => {
    const faces = conePrism({
      id: "c2",
      cx: 100,
      cy: 200,
      radius: 300,
      height: 1400,
      sides: 12,
      apex: "down",
    });
    expect(faces).toHaveLength(13); // 1 base + 12 sides
    const base = faces.find((f) => f.kind === "object-top")!;
    expect(base.normal.x).toBeCloseTo(0, 6);
    expect(base.normal.y).toBeCloseTo(0, 6);
    expect(base.normal.z).toBeCloseTo(1, 6);
    expect(base.vertices.every((v) => v.z === 1400)).toBe(true);
    // ring centered on (cx, cy)
    const xs = base.vertices.map((v) => v.x);
    const ys = base.vertices.map((v) => v.y);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(100, 6);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(200, 6);
    // every side triangle touches the apex at z0
    for (const f of faces.filter((f) => f.kind === "object-side")) {
      expect(f.vertices.some((v) => v.x === 100 && v.y === 200 && v.z === 0)).toBe(true);
    }
  });

  it("orients every normal outward (away from the axis midpoint)", () => {
    for (const apex of ["up", "down"] as const) {
      const faces = conePrism({
        id: "c3",
        cx: 0,
        cy: 0,
        radius: 300,
        height: 1000,
        sides: 8,
        apex,
      });
      const inside = { x: 0, y: 0, z: 500 };
      for (const f of faces) {
        expect(dot(f.normal, sub(centroid(f.vertices), inside))).toBeGreaterThan(0);
        expect(Math.hypot(f.normal.x, f.normal.y, f.normal.z)).toBeCloseTo(1, 6);
      }
    }
  });

  it("skips degenerate cones", () => {
    expect(conePrism({ id: "c4", cx: 0, cy: 0, radius: 0, height: 100, apex: "up" })).toEqual([]);
    expect(conePrism({ id: "c5", cx: 0, cy: 0, radius: 100, height: 0, apex: "down" })).toEqual([]);
  });
});

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

describe("boxPrism / cylinderPrism (#330 phase 4)", () => {
  it("boxPrism builds a rotated box with outward normals", () => {
    const faces = boxPrism({
      id: "p1",
      cx: 500,
      cy: 500,
      width: 800,
      depth: 600,
      height: 1000,
      rotationDeg: 90,
    });
    expect(faces).toHaveLength(6);
    const center = centroid(faces.flatMap((f) => f.vertices));
    for (const f of faces) {
      expect(dot(f.normal, sub(centroid(f.vertices), center))).toBeGreaterThan(0);
      expect(f.id).toBe("p1");
    }
    // rotated 90°: the 800mm width now spans y, the 600mm depth spans x
    const xs = faces.flatMap((f) => f.vertices.map((v) => v.x));
    const ys = faces.flatMap((f) => f.vertices.map((v) => v.y));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(600, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(800, 6);
    const top = faces.find((f) => f.kind === "object-top")!;
    expect(top.vertices.every((v) => v.z === 1000)).toBe(true);
  });

  it("cylinderPrism builds an n-gon prism with top + side faces only", () => {
    const faces = cylinderPrism({ id: "c1", cx: 0, cy: 0, radius: 300, height: 1400, sides: 8 });
    expect(faces).toHaveLength(9); // 1 top + 8 sides
    expect(faces.filter((f) => f.kind === "object-top")).toHaveLength(1);
    expect(faces.filter((f) => f.kind === "object-side")).toHaveLength(8);
    const center = { x: 0, y: 0, z: 700 };
    for (const f of faces) {
      expect(dot(f.normal, sub(centroid(f.vertices), center))).toBeGreaterThan(0);
    }
    const top = faces.find((f) => f.kind === "object-top")!;
    expect(top.vertices.every((v) => v.z === 1400)).toBe(true);
    // all vertices on the radius
    for (const f of faces) {
      for (const v of f.vertices) {
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(300, 6);
      }
    }
  });
});
