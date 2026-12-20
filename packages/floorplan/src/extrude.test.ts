import { describe, expect, it } from "vitest";
import { Floorplan } from "./floorplan.ts";
import { vec } from "./geometry.ts";
import {
  DEFAULT_WALL_HEIGHT_MM,
  boxPrism,
  cylinderPrism,
  extrudeScene,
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
