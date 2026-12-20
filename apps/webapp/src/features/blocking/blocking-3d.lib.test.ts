import { describe, expect, it } from "vitest";
import type { ExtrudedFace, Vec3 } from "@marivo/floorplan";
import {
  buildScene3d,
  depthOf,
  fitProjection,
  projectIso,
  projectScene,
  shade,
} from "./blocking-3d.lib";
import { createEmptyStagePlanState } from "./stage-state.lib";

const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

const face = (
  kind: ExtrudedFace["kind"],
  normal: Vec3,
  vertices: Vec3[],
  id = "f1",
): ExtrudedFace => ({
  kind,
  id,
  vertices,
  normal,
});

describe("isometric projection (#330 phase 4)", () => {
  it("projectIso maps the three axes to the classic isometric directions", () => {
    expect(projectIso(v3(0, 0, 0))).toEqual({ x: 0, y: 0 });
    // +x goes right-down, +y goes left-down, +z goes straight up
    const px = projectIso(v3(1000, 0, 0));
    expect(px.x).toBeCloseTo(1000 * Math.cos(Math.PI / 6), 6);
    expect(px.y).toBeCloseTo(500, 6);
    const py = projectIso(v3(0, 1000, 0));
    expect(py.x).toBeCloseTo(-1000 * Math.cos(Math.PI / 6), 6);
    expect(py.y).toBeCloseTo(500, 6);
    expect(projectIso(v3(0, 0, 1000))).toEqual({ x: 0, y: -1000 });
  });

  it("depthOf grows along the (1,1,1) view direction", () => {
    expect(depthOf(v3(0, 0, 0))).toBe(0);
    expect(depthOf(v3(100, 200, 300))).toBe(600);
  });

  it("projectScene culls back faces and sorts farthest-first", () => {
    const top = face(
      "wall-top",
      v3(0, 0, 1),
      [v3(0, 0, 100), v3(100, 0, 100), v3(100, 100, 100)],
      "top",
    );
    const bottom = face(
      "wall-bottom",
      v3(0, 0, -1),
      [v3(0, 0, 0), v3(100, 0, 0), v3(100, 100, 0)],
      "bottom",
    );
    const near = face(
      "wall-side",
      v3(1, 0, 0),
      [v3(900, 0, 0), v3(900, 100, 0), v3(900, 100, 100)],
      "near",
    );
    const far = face(
      "wall-side",
      v3(0, 1, 0),
      [v3(0, 0, 0), v3(0, 100, 0), v3(0, 100, 100)],
      "far",
    );
    const shapes = projectScene([top, bottom, near, far]);
    // bottom face (normal -z) is back-facing with the default (1,1,1) view
    expect(shapes.map((s) => s.id)).not.toContain("bottom");
    // painter's order: farthest (smallest depth) first
    const depths = shapes.map((s) => s.depth);
    expect([...depths].sort((a, b) => a - b)).toEqual(depths);
    expect(shapes[0].id).toBe("far");
    expect(shapes[shapes.length - 1].id).toBe("near");
  });

  it("projectScene merges circle billboards into the painter's order", () => {
    const top = face("wall-top", v3(0, 0, 1), [v3(0, 0, 0), v3(100, 0, 0), v3(100, 100, 0)], "top");
    const shapes = projectScene([top], [{ id: "head", center: v3(50, 50, 5000), radius: 250 }]);
    const circle = shapes.find((s) => s.kind === "circle");
    expect(circle).toBeTruthy();
    // the head is high above the floor -> closest to the viewer -> drawn last
    expect(shapes[shapes.length - 1].kind).toBe("circle");
    expect((circle as { radius: number }).radius).toBe(250);
  });

  it("shade brightens faces facing the light and darkens others", () => {
    const base: [number, number, number] = [200, 200, 200];
    const top = shade(v3(0, 0, 1), base);
    const side = shade(v3(1, 0, 0), base);
    const brightness = (rgb: string) => Number(rgb.match(/\d+/)![0]);
    expect(brightness(top)).toBeGreaterThan(brightness(side));
    expect(top).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
  });

  it("fitProjection centers the drawing inside the viewport with a margin", () => {
    const fit = fitProjection(
      [
        { x: 0, y: 0 },
        { x: 1000, y: 500 },
      ],
      800,
      600,
      24,
    );
    // the 1000x500 drawing fits the 752x552 inner box -> scale limited by width
    expect(fit.scale).toBeCloseTo(752 / 1000, 6);
    const p0 = { x: 0 * fit.scale + fit.offsetX, y: 0 * fit.scale + fit.offsetY };
    const p1 = { x: 1000 * fit.scale + fit.offsetX, y: 500 * fit.scale + fit.offsetY };
    expect(p0.x).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(p1.x).toBeLessThanOrEqual(800 - 24 + 1e-6);
    expect(p0.y).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(p1.y).toBeLessThanOrEqual(600 - 24 + 1e-6);
  });

  it("fitProjection handles an empty scene", () => {
    expect(fitProjection([], 800, 600)).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
  });
});

describe("buildScene3d (#330 phase 4)", () => {
  it("extrudes the floorplan and adds seats, props and characters", () => {
    const state = createEmptyStagePlanState("Test");
    // default floorplan: 4 walls + 24 armchairs; add one prop and one character
    state.elements = [
      {
        id: "prop-1",
        kind: "prop",
        label: "Table",
        xMm: 2000,
        yMm: 2000,
        layer: "props",
        widthMm: 800,
        heightMm: 600,
      },
      {
        id: "char-1",
        kind: "character",
        label: "Alice",
        xMm: 3000,
        yMm: 3000,
        layer: "characters",
        widthMm: 600,
        heightMm: 600,
      },
    ] as typeof state.elements;

    const scene = buildScene3d(state);
    // 4 walls x 6 faces + 1 room floor + 24 seat boxes x 6 + prop box x 6 + character cylinder (1 top + 10 sides)
    const wallFaces = scene.faces.filter((f) => f.kind.startsWith("wall"));
    expect(wallFaces).toHaveLength(24);
    expect(scene.faces.filter((f) => f.kind === "room-floor")).toHaveLength(1);
    expect(scene.faces.filter((f) => f.id === "prop-1")).toHaveLength(6);
    expect(scene.faces.filter((f) => f.id === "char-1")).toHaveLength(11);
    expect(scene.billboards).toHaveLength(1);
    expect(scene.billboards[0].id).toBe("char-1-head");
    // off-stage elements are skipped
    state.elements[0].onStage = false;
    const scene2 = buildScene3d(state);
    expect(scene2.faces.filter((f) => f.id === "prop-1")).toHaveLength(0);
  });

  it("colors floors by material and objects by role", () => {
    const state = createEmptyStagePlanState("Test");
    const scene = buildScene3d(state);
    const floor = scene.faces.find((f) => f.kind === "room-floor")!;
    expect(scene.colorOf(floor.id, floor.kind)).toEqual([247, 243, 234]);
    const wall = scene.faces.find((f) => f.kind === "wall-top")!;
    expect(scene.colorOf(wall.id, wall.kind)).toEqual([224, 224, 224]);
    const seat = scene.faces.find((f) => f.kind === "object-top")!;
    expect(scene.colorOf(seat.id, seat.kind)).toEqual([185, 28, 28]);
  });
});
