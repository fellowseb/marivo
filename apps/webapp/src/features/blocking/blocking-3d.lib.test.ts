import { describe, expect, it } from "vitest";
import type { ExtrudedFace, Vec3 } from "@marivo/floorplan";
import type { Pose } from "./blocking.models";
import {
  DOOR_HEIGHT_MM,
  SCENE_COLORS,
  WINDOW_SILL_MM,
  buildScene3d,
  dashSegments,
  depthOf,
  emitWallWithOpenings,
  fitProjection,
  projectFloorEllipse,
  projectIso,
  projectScene,
  rotatePlanVec,
  shade,
  subdivideLargeFaces,
} from "./blocking-3d.lib";
import { toPackageFloorplan } from "./floorplan-bridge.lib";
import {
  createEmptyStagePlanState,
  addCharacter,
  createConfiguration,
  createProp,
  updateElement,
} from "./stage-state.lib";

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
    const p0 = { x: fit.offsetX, y: fit.offsetY };
    const p1 = { x: 1000 * fit.scale + fit.offsetX, y: 500 * fit.scale + fit.offsetY };
    expect(p0.x).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(p1.x).toBeLessThanOrEqual(800 - 24 + 1e-6);
    expect(p0.y).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(p1.y).toBeLessThanOrEqual(600 - 24 + 1e-6);
  });

  it("fitProjection handles an empty scene", () => {
    expect(fitProjection([], 800, 600)).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
  });

  it("projectScene orientation 90 (front-left) mirrors the view and inverts culling and depth", () => {
    const top = face(
      "wall-top",
      v3(0, 0, 1),
      [v3(1000, 0, 0), v3(1000, 100, 0), v3(1000, 0, 100)],
      "top",
    );
    const plusX = face(
      "wall-side",
      v3(1, 0, 0),
      [v3(0, 0, 0), v3(0, 100, 0), v3(0, 100, 100)],
      "plusX",
    );
    const minusX = face(
      "wall-side",
      v3(-1, 0, 0),
      [v3(0, 0, 0), v3(0, 100, 0), v3(0, 100, 100)],
      "minusX",
    );

    // default camera (front-right, +x+y+z): the +x-facing side is visible
    expect(projectScene([plusX, minusX]).map((s) => s.id)).toEqual(["plusX"]);
    // front-left camera (-x+y+z): culling inverts
    expect(projectScene([plusX, minusX], [], 90).map((s) => s.id)).toEqual(["minusX"]);

    // at 90° the camera frame maps (x, y) -> (y, -x): for this vertex the
    // screen x is unchanged and the screen y negates
    const def = projectScene([top])[0] as { points: { x: number; y: number }[] };
    const flip = projectScene([top], [], 90)[0] as { points: { x: number; y: number }[] };
    expect(flip.points[0].x).toBeCloseTo(def.points[0].x, 6);
    expect(flip.points[0].y).toBeCloseTo(-def.points[0].y, 6);

    // depth order inverts: the right side (+x) becomes far, the origin near
    const right = face(
      "wall-top",
      v3(0, 0, 1),
      [v3(6000, 0, 0), v3(6100, 0, 0), v3(6000, 100, 0)],
      "right",
    );
    const origin = face(
      "wall-top",
      v3(0, 0, 1),
      [v3(0, 0, 0), v3(100, 0, 0), v3(0, 100, 0)],
      "origin",
    );
    expect(projectScene([right, origin]).map((s) => s.id)).toEqual(["origin", "right"]);
    expect(projectScene([right, origin], [], 90).map((s) => s.id)).toEqual(["right", "origin"]);
  });

  it("intermediate orientations are true rotations: pre-rotating the scene by -45° and projecting at 45° equals projecting at 90°", () => {
    // this is what the animated camera transition relies on (#330): every
    // intermediate angle of the ease renders a consistent view
    const faces = [
      face("wall-top", v3(0, 0, 1), [v3(1000, 0, 0), v3(1000, 100, 0), v3(1000, 0, 100)], "a"),
      face("wall-side", v3(1, 0, 0), [v3(0, 0, 0), v3(0, 100, 0), v3(0, 100, 100)], "b"),
      face("wall-side", v3(0, 1, 0), [v3(0, 0, 0), v3(100, 0, 0), v3(100, 0, 100)], "c"),
    ];
    const preRotated = faces.map((f) => ({
      ...f,
      vertices: f.vertices.map((v) => rotatePlanVec(v, -45)),
      normal: rotatePlanVec(f.normal, -45),
    }));
    const viaIntermediate = projectScene(preRotated, [], 45);
    const direct = projectScene(faces, [], 90);
    expect(viaIntermediate.map((s) => s.id)).toEqual(direct.map((s) => s.id));
    for (let i = 0; i < direct.length; i++) {
      const a = viaIntermediate[i];
      const b = direct[i];
      if (a.kind === "polygon" && b.kind === "polygon") {
        expect(a.points).toHaveLength(b.points.length);
        a.points.forEach((p, j) => {
          expect(p.x).toBeCloseTo(b.points[j].x, 6);
          expect(p.y).toBeCloseTo(b.points[j].y, 6);
        });
      }
    }
  });

  it("intermediate orientations project finite coordinates (no NaN mid-animation)", () => {
    const faces = [
      face("wall-top", v3(0, 0, 1), [v3(1000, 0, 0), v3(1000, 100, 0), v3(1000, 0, 100)], "a"),
      face("wall-side", v3(1, 0, 0), [v3(0, 0, 0), v3(0, 100, 0), v3(0, 100, 100)], "b"),
    ];
    for (const deg of [15, 30, 45, 60, 75]) {
      for (const shape of projectScene(faces, [], deg)) {
        if (shape.kind !== "polygon") continue;
        for (const p of shape.points) {
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
        }
        expect(Number.isFinite(shape.depth)).toBe(true);
      }
    }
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
    // cutaway keeps the far walls (back + left); the right wall is hidden
    // (between camera and stage) and the stage-front line becomes a floor
    // marking instead of a wall prism. Long walls are strip-subdivided
    // (#330), so assert on the kept wall ids, not a face count.
    const wallIds = new Set(scene.faces.filter((f) => f.kind.startsWith("wall")).map((f) => f.id));
    expect([...wallIds].sort()).toEqual(["wall-back", "wall-left"]);
    expect(scene.faces.filter((f) => f.kind === "room-floor")).toHaveLength(1);
    expect(scene.faces.filter((f) => f.kind === "floor-marking")).toHaveLength(1);
    // prop-rect model: one box (6 faces, sub-id prop-1#0)
    expect(scene.faces.filter((f) => f.id.startsWith("prop-1"))).toHaveLength(6);
    // character-base model: cone body (13) + shoulders box (6) + nose cone (9)
    expect(scene.faces.filter((f) => f.id.startsWith("char-1"))).toHaveLength(28);
    expect(scene.billboards).toHaveLength(1);
    expect(scene.billboards[0].id).toBe("char-1#1");
    // off-stage elements are skipped
    state.elements[0].onStage = false;
    const scene2 = buildScene3d(state);
    expect(scene2.faces.filter((f) => f.id.startsWith("prop-1"))).toHaveLength(0);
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

  it("drops walls that stand between the camera and the stage (cutaway)", () => {
    const state = createEmptyStagePlanState("Test");
    const scene = buildScene3d(state);
    const wallIds = new Set(scene.faces.filter((f) => f.kind.startsWith("wall")).map((f) => f.id));
    // camera at +x+y: the right wall (max x) hides the stage -> dropped
    expect(wallIds.has("wall-right")).toBe(false);
    // back and left walls are behind the stage -> kept as backdrop
    expect(wallIds.has("wall-back")).toBe(true);
    expect(wallIds.has("wall-left")).toBe(true);
  });

  it("orientation 90 (front-left) moves the cutaway to the left wall", () => {
    const state = createEmptyStagePlanState("Test");
    const scene = buildScene3d(state, undefined, 90);
    const wallIds = new Set(scene.faces.filter((f) => f.kind.startsWith("wall")).map((f) => f.id));
    // camera at -x+y (front-left): the left wall (min x) stands between the
    // camera and the stage -> dropped; back and right walls become backdrop
    expect(wallIds.has("wall-left")).toBe(false);
    expect(wallIds.has("wall-back")).toBe(true);
    expect(wallIds.has("wall-right")).toBe(true);
  });

  it("the cutaway switches side at the animation midpoint: 30° keeps the 0° side, 60° the 90° side", () => {
    // during the eased camera transition (#330) the hidden wall must swap
    // exactly once, halfway through the rotation
    const state = createEmptyStagePlanState("Test");
    const wallIdsAt = (deg: number) => {
      const scene = buildScene3d(state, undefined, deg);
      return new Set(scene.faces.filter((f) => f.kind.startsWith("wall")).map((f) => f.id));
    };
    const at30 = wallIdsAt(30);
    expect(at30.has("wall-right")).toBe(false);
    expect(at30.has("wall-left")).toBe(true);
    expect(at30.has("wall-back")).toBe(true);
    const at60 = wallIdsAt(60);
    expect(at60.has("wall-left")).toBe(false);
    expect(at60.has("wall-right")).toBe(true);
    expect(at60.has("wall-back")).toBe(true);
  });

  it("draws room floors before the objects standing on them at any orientation (#330 clipping)", () => {
    // regression: a large floor sorted by mean vertex depth (its center)
    // used to draw AFTER objects standing in its far half, painting the
    // floor over them; which half is "far" depends on the camera yaw, so
    // the clipping appeared when the orientation changed. Floors are the
    // ground plane (z = 0): they always draw first now.
    const positions: [number, number][] = [
      [500, 500],
      [3500, 3500],
      [6500, 6500],
      [500, 6500],
      [6500, 500],
      [3500, 500],
      [500, 3500],
    ];
    for (const deg of [0, 30, 45, 60, 90]) {
      let state = createEmptyStagePlanState("Test");
      positions.forEach(([x, y], i) => {
        state = addCharacter(state, { id: `c${i}`, label: `C${i}` });
        state = updateElement(state, `char-c${i}`, { xMm: x, yMm: y });
      });
      const scene = buildScene3d(state, undefined, deg);
      const shapes = projectScene(scene.faces, scene.billboards, deg);
      const lastFloorIdx = shapes.reduce(
        (acc, s, i) => (s.kind === "polygon" && s.faceKind === "room-floor" ? i : acc),
        -1,
      );
      expect(lastFloorIdx).toBeGreaterThanOrEqual(0);
      // every character shape (body faces + head billboard) draws after
      // every floor polygon, at any camera yaw
      shapes.forEach((s, i) => {
        if (s.id.startsWith("char-")) {
          expect(i, `deg=${deg} ${s.id} draws before the floor`).toBeGreaterThan(lastFloorIdx);
        }
      });
    }
  });

  it("keeps freestanding walls that occlude nothing", () => {
    const state = createEmptyStagePlanState("Test");
    // isolated wall behind the stage: no derived room, no sight line crosses it
    state.plan.floorplan.walls.push({
      id: "free-1",
      a: { x: 1000, y: -3000 },
      b: { x: 5000, y: -3000 },
      thickness: 100,
    });
    const scene = buildScene3d(state);
    const free = scene.faces.filter((f) => f.id === "free-1" && f.kind.startsWith("wall"));
    // kept (not cut away) and strip-subdivided along its 4000mm length (#330)
    expect(free.length).toBeGreaterThan(6);
  });

  it("renders the stage-front line as a floor marking, not a wall", () => {
    const state = createEmptyStagePlanState("Test");
    const scene = buildScene3d(state);
    expect(scene.faces.some((f) => f.id === "stage-front" && f.kind.startsWith("wall"))).toBe(
      false,
    );
    const marking = scene.faces.find((f) => f.id === "stage-front-mark");
    expect(marking?.kind).toBe("floor-marking");
    expect(scene.colorOf("stage-front-mark", "floor-marking")).toEqual(SCENE_COLORS.markingStrong);
  });

  it("renders room separators as dashed floor markings, not walls", () => {
    const state = createEmptyStagePlanState("Test");
    // vertical separator splitting the stage (7000x7000 plan, stage depth 5000)
    state.plan.floorplan.walls.push({
      id: "sep-1",
      a: { x: 3500, y: 50 },
      b: { x: 3500, y: 5000 },
      thickness: 100,
      data: { semantics: { type: "generic" }, style: { role: "roomSeparator" } },
    });
    const scene = buildScene3d(state);
    expect(scene.faces.some((f) => f.id === "sep-1" && f.kind.startsWith("wall"))).toBe(false);
    const dashes = scene.faces.filter(
      (f) => f.kind === "floor-marking" && f.id.startsWith("sep-1-dash-"),
    );
    // 4950mm long, 300mm dash + 150mm gap -> 11 dashes
    expect(dashes).toHaveLength(11);
    expect(scene.colorOf(dashes[0].id, "floor-marking")).toEqual(SCENE_COLORS.marking);
  });

  it("animates elements along their playhead poses (#249)", () => {
    const state = createEmptyStagePlanState("Test");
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

    // vertex centroid of an element's faces (symmetric -> exact center)
    const centerOf = (scene: ReturnType<typeof buildScene3d>, id: string) => {
      const vertices = scene.faces.filter((f) => f.id === id).flatMap((f) => f.vertices);
      return {
        x: vertices.reduce((s, v) => s + v.x, 0) / vertices.length,
        y: vertices.reduce((s, v) => s + v.y, 0) / vertices.length,
      };
    };

    // without poses: static plan positions
    const staticScene = buildScene3d(state);
    expect(centerOf(staticScene, "prop-1#0").x).toBeCloseTo(2000, 6);
    expect(centerOf(staticScene, "prop-1#0").y).toBeCloseTo(2000, 6);

    // with poses: the prop moves and rotates, the character + head follow
    const poses = new Map<string, Pose>([
      ["prop-1", { xMm: 1000, yMm: 1500, rotationDeg: 90 }],
      ["char-1", { xMm: 4000, yMm: 2500, rotationDeg: 0 }],
    ]);
    const posed = buildScene3d(state, poses);
    const propCenter = centerOf(posed, "prop-1#0");
    expect(propCenter.x).toBeCloseTo(1000, 6);
    expect(propCenter.y).toBeCloseTo(1500, 6);
    // rotation 90°: the 800mm width now spans y, the 600mm depth spans x
    const propVertices = posed.faces.filter((f) => f.id === "prop-1#0").flatMap((f) => f.vertices);
    const xs = propVertices.map((v) => v.x);
    const ys = propVertices.map((v) => v.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(600, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(800, 6);
    // character body (cone sub-id #0) follows the pose
    const charCenter = centerOf(posed, "char-1#0");
    expect(charCenter.x).toBeCloseTo(4000, 6);
    expect(charCenter.y).toBeCloseTo(2500, 6);
    // head billboard follows too
    const head = posed.billboards.find((b) => b.id === "char-1#1")!;
    expect(head.center.x).toBe(4000);
    expect(head.center.y).toBe(2500);
  });
});

describe("dashSegments (#330 phase 4)", () => {
  it("splits a segment into dash/gap pairs, clamping the last dash", () => {
    const segments = dashSegments({ x: 0, y: 0 }, { x: 1000, y: 0 }, 300, 150);
    expect(segments).toHaveLength(3);
    expect(segments[0]).toEqual([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ]);
    expect(segments[1]).toEqual([
      { x: 450, y: 0 },
      { x: 750, y: 0 },
    ]);
    // last dash clamped to the segment end
    expect(segments[2]).toEqual([
      { x: 900, y: 0 },
      { x: 1000, y: 0 },
    ]);
  });

  it("returns no segments for degenerate input", () => {
    expect(dashSegments({ x: 0, y: 0 }, { x: 0, y: 0 }, 300, 150)).toEqual([]);
    expect(dashSegments({ x: 0, y: 0 }, { x: 1000, y: 0 }, 0, 150)).toEqual([]);
  });
});

describe("subdivideLargeFaces (#330 large-prop clipping)", () => {
  const quad = (id: string, kind: ExtrudedFace["kind"], w: number, d: number): ExtrudedFace => ({
    kind,
    id,
    vertices: [v3(0, 0, 500), v3(w, 0, 500), v3(w, d, 500), v3(0, d, 500)],
    normal: v3(0, 0, 1),
  });

  it("splits a large object face into smaller coplanar cells keeping id, kind and normal", () => {
    const face = quad("table#0", "object-top", 2000, 1000);
    const cells = subdivideLargeFaces([face]);
    expect(cells.length).toBeGreaterThan(1);
    for (const c of cells) {
      expect(c.id).toBe("table#0");
      expect(c.kind).toBe("object-top");
      expect(c.normal).toEqual(v3(0, 0, 1));
      expect(c.vertices).toHaveLength(3);
      // coplanar: every vertex stays at the original height
      for (const v of c.vertices) expect(v.z).toBe(500);
      // cells stay inside the original footprint
      for (const v of c.vertices) {
        expect(v.x).toBeGreaterThanOrEqual(0);
        expect(v.x).toBeLessThanOrEqual(2000);
        expect(v.y).toBeGreaterThanOrEqual(0);
        expect(v.y).toBeLessThanOrEqual(1000);
      }
    }
    // the cells tile the original area (fan + midpoint splits preserve area)
    const area = (t: Vec3[]) =>
      Math.abs((t[1].x - t[0].x) * (t[2].y - t[0].y) - (t[2].x - t[0].x) * (t[1].y - t[0].y)) / 2;
    const total = cells.reduce((s, c) => s + area(c.vertices), 0);
    expect(total).toBeCloseTo(2000 * 1000, 6);
  });

  it("leaves small props, walls, floors and object bottoms untouched", () => {
    const small = quad("prop#0", "object-top", 800, 600);
    const wall = quad("wall-1", "wall-side", 800, 10);
    const floor = quad("room-1", "room-floor", 3000, 3000);
    const bottom = quad("prop#0", "object-bottom", 3000, 3000);
    const out = subdivideLargeFaces([small, wall, floor, bottom]);
    expect(out).toHaveLength(4);
    expect(out[0]).toBe(small);
    expect(out[1]).toBe(wall);
    expect(out[2]).toBe(floor);
    expect(out[3]).toBe(bottom);
  });

  it("strip-subdivides long wall faces along their plan axis", () => {
    // a 3000mm long, 500mm tall vertical wall side: full-height strips (#330)
    const wall: ExtrudedFace = {
      kind: "wall-side",
      id: "wall-1",
      vertices: [v3(0, 0, 0), v3(3000, 0, 0), v3(3000, 0, 500), v3(0, 0, 500)],
      normal: v3(0, 1, 0),
    };
    const cells = subdivideLargeFaces([wall]);
    expect(cells.length).toBeGreaterThan(2);
    for (const c of cells) {
      expect(c.id).toBe("wall-1");
      expect(c.kind).toBe("wall-side");
      // strips keep the full height: z spans the original 0..500 range
      const zs = c.vertices.map((v) => v.z);
      expect(Math.min(...zs)).toBe(0);
      expect(Math.max(...zs)).toBe(500);
      // plan extent of a cell stays within the target strip width
      const xs = c.vertices.map((v) => v.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(310);
    }
  });

  it("preserves winding: cell normals computed from vertices match the original normal", () => {
    const face = quad("table#0", "object-top", 2000, 1000);
    for (const c of subdivideLargeFaces([face])) {
      const [a, b, d] = c.vertices;
      const cross = {
        x: (b.y - a.y) * (d.z - a.z) - (b.z - a.z) * (d.y - a.y),
        y: (b.z - a.z) * (d.x - a.x) - (b.x - a.x) * (d.z - a.z),
        z: (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x),
      };
      // same hemisphere as the original +z normal
      expect(cross.z).toBeGreaterThan(0);
    }
  });

  it("flags only the original boundary edges for stroking (no interior mesh)", () => {
    const face = quad("table#0", "object-top", 2000, 1000);
    const cells = subdivideLargeFaces([face]);
    const flagged = cells.flatMap((c) =>
      (c.strokeEdges ?? []).map(([i, j]) => [c.vertices[i], c.vertices[j]] as const),
    );
    expect(flagged.length).toBeGreaterThan(0);
    for (const [p, q] of flagged) {
      // both endpoints on the rectangle boundary, edge axis-aligned
      const onBoundary = (v: Vec3) => v.x === 0 || v.x === 2000 || v.y === 0 || v.y === 1000;
      expect(onBoundary(p)).toBe(true);
      expect(onBoundary(q)).toBe(true);
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
    // fully interior cells stroke nothing
    const interior = cells.filter((c) =>
      c.vertices.every((v) => v.x > 0 && v.x < 2000 && v.y > 0 && v.y < 1000),
    );
    expect(interior.length).toBeGreaterThan(0);
    for (const c of interior) expect(c.strokeEdges).toEqual([]);
  });
});

describe("large prop vs intersecting character painter order (#330)", () => {
  /** screen bbox of a projected shape */
  const bbox = (s: {
    kind: string;
    points?: { x: number; y: number }[];
    center?: { x: number; y: number };
    radius?: number;
  }) => {
    if (s.kind === "circle") {
      const c = s.center!;
      const r = s.radius!;
      return { x0: c.x - r, x1: c.x + r, y0: c.y - r, y1: c.y + r };
    }
    const xs = s.points!.map((p) => p.x);
    const ys = s.points!.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const overlaps = (a: ReturnType<typeof bbox>, b: ReturnType<typeof bbox>) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  const sceneWith = (charX: number, charY: number, deg: number) => {
    let state = createEmptyStagePlanState("Test");
    // large table: 2000x1000mm centered at (3500, 2500) — the configuration
    // dimensions win over the element's in buildScene3d
    state = createProp(state, "Table", 100, {
      id: "cfg-table",
      name: "Big table",
      visualId: "prop-rect",
      widthMm: 2000,
      heightMm: 1000,
    });
    const table = state.elements[state.elements.length - 1];
    state = updateElement(state, table.id, { xMm: 3500, yMm: 2500 });
    state = addCharacter(state, { id: "c0", label: "C0" });
    state = updateElement(state, "char-c0", { xMm: charX, yMm: charY });
    const scene = buildScene3d(state, undefined, deg);
    const shapes = projectScene(scene.faces, scene.billboards, deg);
    return { tableId: table.id, shapes };
  };

  it("a character intersecting the table's far half is no longer hidden behind the WHOLE table", () => {
    for (const deg of [0, 90]) {
      // inside the footprint, on the far side of the table center
      const { tableId, shapes } = sceneWith(deg === 0 ? 3000 : 4000, deg === 0 ? 2000 : 3000, deg);
      const charIdx = shapes
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.id.startsWith("char-c0"));
      const tableIdx = shapes.map((s, i) => ({ s, i })).filter(({ s }) => s.id.startsWith(tableId));
      expect(tableIdx.length).toBeGreaterThan(3); // subdivided into cells
      // overlapping (screen bbox) pairs: cells drawn AFTER a character shape
      // cover it; cells drawn BEFORE let the character paint over the table
      let covered = 0;
      let characterOverTable = 0;
      for (const { s: cs, i: ci } of charIdx) {
        for (const { s: ts, i: ti } of tableIdx) {
          if (!overlaps(bbox(cs), bbox(ts))) continue;
          if (ti > ci) covered++;
          else characterOverTable++;
        }
      }
      // before subdivision every visible table face sorted after the whole
      // character (covered > 0, characterOverTable = 0): the character seemed
      // behind the entire table. Now the far cells sort before it.
      expect(covered).toBeGreaterThan(0);
      expect(characterOverTable).toBeGreaterThan(0);
    }
  });

  it("a character clearly in front of the table still draws over all of it", () => {
    for (const deg of [0, 90]) {
      // nearer to the camera than the table's near edge, no intersection
      const { tableId, shapes } = sceneWith(deg === 0 ? 4600 : 2400, deg === 0 ? 3600 : 1400, deg);
      const charIdx = shapes
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.id.startsWith("char-c0"));
      const tableIdx = shapes.map((s, i) => ({ s, i })).filter(({ s }) => s.id.startsWith(tableId));
      for (const { s: cs, i: ci } of charIdx) {
        for (const { s: ts, i: ti } of tableIdx) {
          if (!overlaps(bbox(cs), bbox(ts))) continue;
          expect(ti, `deg=${deg} table cell covers a character in front`).toBeLessThan(ci);
        }
      }
    }
  });
});

describe("prop in front of a backdrop wall (#330)", () => {
  const shapeBbox = (s: {
    kind: string;
    points?: { x: number; y: number }[];
    center?: { x: number; y: number };
    radius?: number;
  }) => {
    if (s.kind === "circle") {
      const c = s.center!;
      const r = s.radius!;
      return { x0: c.x - r, x1: c.x + r, y0: c.y - r, y1: c.y + r };
    }
    const xs = s.points!.map((p) => p.x);
    const ys = s.points!.map((p) => p.y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const bboxOverlap = (a: ReturnType<typeof shapeBbox>, b: ReturnType<typeof shapeBbox>): boolean =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  it("draws the prop after every wall cell it overlaps on screen, at both orientations", () => {
    // the back wall is a backdrop (kept by the cutaway) at 0 and 90 degrees
    for (const deg of [0, 90]) {
      for (const [px, py] of [
        [3500, 250],
        [3500, 600],
        [2000, 250],
        [5000, 250],
      ]) {
        let state = createEmptyStagePlanState("Test");
        state = createProp(state, "Light", 100, {
          id: "cfg-light",
          name: "Light",
          visualId: "prop-rect",
          widthMm: 600,
          heightMm: 600,
        });
        const prop = state.elements[state.elements.length - 1];
        state = updateElement(state, prop.id, { xMm: px, yMm: py });
        const scene = buildScene3d(state, undefined, deg);
        const shapes = projectScene(scene.faces, scene.billboards, deg);
        const propShapes = shapes
          .map((s, i) => ({ s, i }))
          .filter(({ s }) => s.id.startsWith(prop.id));
        const wallShapes = shapes.map((s, i) => ({ s, i })).filter(({ s }) => s.id === "wall-back");
        expect(wallShapes.length).toBeGreaterThan(6); // strip-subdivided
        let overlaps = 0;
        for (const { s: ps, i: pi } of propShapes) {
          for (const { s: ws, i: wi } of wallShapes) {
            if (!bboxOverlap(shapeBbox(ps), shapeBbox(ws))) continue;
            overlaps++;
            expect(
              wi,
              `deg=${deg} prop@(${px},${py}): wall cell drawn after the prop in front of it`,
            ).toBeLessThan(pi);
          }
        }
        // the prop really overlaps the wall on screen (test is meaningful)
        expect(overlaps).toBeGreaterThan(0);
      }
    }
  });
});

describe("emitWallWithOpenings (#330 openings)", () => {
  /** group faces by box id and return each box's plan-x / z extents */
  const boxesOf = (faces: ExtrudedFace[]) => {
    const byId = new Map<string, ExtrudedFace[]>();
    for (const f of faces) byId.set(f.id, [...(byId.get(f.id) ?? []), f]);
    return [...byId.entries()]
      .map(([id, fs]) => {
        const xs = fs.flatMap((f) => f.vertices.map((v) => v.x));
        const zs = fs.flatMap((f) => f.vertices.map((v) => v.z));
        return {
          id,
          x0: Math.min(...xs),
          x1: Math.max(...xs),
          z0: Math.min(...zs),
          z1: Math.max(...zs),
        };
      })
      .sort((a, b) => a.x0 - b.x0 || a.z0 - b.z0);
  };

  const backWall = () => {
    const state = createEmptyStagePlanState("Test");
    const fp = toPackageFloorplan(state.plan.floorplan);
    const wall = fp.getWalls().find((w) => w.id === "wall-back")!;
    return { fp, wall };
  };

  it("cuts a door gap with a lintel above it", () => {
    const { fp, wall } = backWall();
    // wall-back runs x 50→6950 at y=50, thickness 100, default height 2500;
    // both ends weld with the side walls so they extend by ht=50.
    const faces = emitWallWithOpenings(fp, wall, [
      { id: "o1", kind: "door", wallId: "wall-back", offsetMm: 3450, widthMm: 900 },
    ]);
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.every((f) => f.kind.startsWith("wall"))).toBe(true);
    const boxes = boxesOf(faces);
    expect(boxes).toHaveLength(3);
    // solid [0..3050] full height, lintel [3050..3950] z 2100..2500,
    // solid [3950..7000] full height
    expect(boxes[0].x0).toBeCloseTo(0, 6);
    expect(boxes[0].x1).toBeCloseTo(3050, 6);
    expect(boxes[0].z0).toBeCloseTo(0, 6);
    expect(boxes[0].z1).toBeCloseTo(2500, 6);
    expect(boxes[1].x0).toBeCloseTo(3050, 6);
    expect(boxes[1].x1).toBeCloseTo(3950, 6);
    expect(boxes[1].z0).toBeCloseTo(DOOR_HEIGHT_MM, 6);
    expect(boxes[1].z1).toBeCloseTo(2500, 6);
    expect(boxes[2].x0).toBeCloseTo(3950, 6);
    expect(boxes[2].x1).toBeCloseTo(7000, 6);
    expect(boxes[2].z0).toBeCloseTo(0, 6);
    expect(boxes[2].z1).toBeCloseTo(2500, 6);
  });

  it("cuts a window as sill + gap + lintel", () => {
    const { fp, wall } = backWall();
    const faces = emitWallWithOpenings(fp, wall, [
      { id: "o1", kind: "window", wallId: "wall-back", offsetMm: 3450, widthMm: 1200 },
    ]);
    const boxes = boxesOf(faces);
    expect(boxes).toHaveLength(4);
    // solid [0..2900], sill [2900..4100] z 0..900, lintel same x z 2100..2500,
    // solid [4100..7000]
    expect(boxes[0].x1).toBeCloseTo(2900, 6);
    expect(boxes[0].z1).toBeCloseTo(2500, 6);
    expect(boxes[1].x0).toBeCloseTo(2900, 6);
    expect(boxes[1].x1).toBeCloseTo(4100, 6);
    expect(boxes[1].z0).toBeCloseTo(0, 6);
    expect(boxes[1].z1).toBeCloseTo(WINDOW_SILL_MM, 6);
    expect(boxes[2].x0).toBeCloseTo(2900, 6);
    expect(boxes[2].x1).toBeCloseTo(4100, 6);
    expect(boxes[2].z0).toBeCloseTo(DOOR_HEIGHT_MM, 6);
    expect(boxes[2].z1).toBeCloseTo(2500, 6);
    expect(boxes[3].x0).toBeCloseTo(4100, 6);
    expect(boxes[3].x1).toBeCloseTo(7000, 6);
  });

  it("merges overlapping openings instead of emitting negative segments", () => {
    const { fp, wall } = backWall();
    const faces = emitWallWithOpenings(fp, wall, [
      { id: "o1", kind: "door", wallId: "wall-back", offsetMm: 3450, widthMm: 900 },
      { id: "o2", kind: "door", wallId: "wall-back", offsetMm: 3700, widthMm: 900 },
    ]);
    const boxes = boxesOf(faces);
    // spans [3000..3900] and [3250..4150] merge into [3000..4150]:
    // solid [0..3050], lintel [3050..4200], solid [4200..7000]
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => b.x1 > b.x0 && b.z1 > b.z0)).toBe(true);
    expect(boxes[1].x0).toBeCloseTo(3050, 6);
    expect(boxes[1].x1).toBeCloseTo(4200, 6);
  });
});

describe("buildScene3d openings (#330)", () => {
  it("renders walls with openings as segments and skips cut-away walls", () => {
    const state = createEmptyStagePlanState("Test");
    state.openings = [
      { id: "o1", kind: "door", wallId: "wall-back", offsetMm: 3450, widthMm: 900 },
      { id: "o2", kind: "door", wallId: "wall-right", offsetMm: 1000, widthMm: 900 },
    ];
    const scene = buildScene3d(state);
    const wallIds = new Set(scene.faces.filter((f) => f.kind.startsWith("wall")).map((f) => f.id));
    // the plain wall prism is replaced by opening segments
    expect(wallIds.has("wall-back")).toBe(false);
    expect([...wallIds].some((id) => id.startsWith("wall-back-opening-"))).toBe(true);
    // wall-right is dropped by the cutaway, opening included
    expect([...wallIds].some((id) => id.startsWith("wall-right"))).toBe(false);
    // opening faces take the wall color
    const f = scene.faces.find((face) => face.id.startsWith("wall-back-opening-"))!;
    expect(scene.colorOf(f.id, f.kind)).toEqual(SCENE_COLORS.wall);
  });
});

describe("lighting model (#347)", () => {
  const base: [number, number, number] = [200, 200, 200];
  const brightness = (rgb: string) => Number(rgb.match(/\d+/)![0]);

  it("shade orders up-facing > side > down-facing (hemispheric ambient + key light)", () => {
    const top = brightness(shade(v3(0, 0, 1), base));
    const side = brightness(shade(v3(1, 0, 0), base));
    const bottom = brightness(shade(v3(0, 0, -1), base));
    expect(top).toBeGreaterThan(side);
    expect(side).toBeGreaterThan(bottom);
  });

  it("shade lifts faces the key light misses via the fill light", () => {
    // (1,0,0) is turned away from the key light (dot < 0) but toward the
    // fill light → brighter than the legacy flat 0.45 ambient (90 here)
    expect(brightness(shade(v3(1, 0, 0), base))).toBeGreaterThan(200 * 0.45);
  });

  it("shade adds a Blinn-Phong highlight only with a specular material", () => {
    const norm = (v: Vec3): Vec3 => {
      const l = Math.hypot(v.x, v.y, v.z);
      return { x: v.x / l, y: v.y / l, z: v.z / l };
    };
    const key = norm(v3(-0.35, -0.5, 0.79));
    const view = norm(v3(1, 1, 1));
    const half = norm(v3(key.x + view.x, key.y + view.y, key.z + view.z));
    const matte = shade(half, base);
    const glossy = shade(half, base, { specular: 0.6, shininess: 24 });
    expect(brightness(glossy)).toBeGreaterThan(brightness(matte));
    // default material is matte: identical to the 2-argument call
    expect(shade(half, base, {})).toBe(matte);
    // facing away from the half vector: no highlight even with specular
    expect(shade(v3(0, 0, -1), base, { specular: 1 })).toBe(shade(v3(0, 0, -1), base));
  });

  it("projectScene stores normals in the camera frame, so the fixed light follows the camera yaw", () => {
    const f = face(
      "object-side",
      v3(0, 1, 0),
      [v3(0, 0, 0), v3(100, 0, 0), v3(100, 0, 100)],
      "side",
    );
    const at0 = projectScene([f], [], 0).find((s) => s.kind === "polygon");
    const at90 = projectScene([f], [], 90).find((s) => s.kind === "polygon");
    if (!at0 || at0.kind !== "polygon" || !at90 || at90.kind !== "polygon") {
      throw new Error("expected visible polygons at both orientations");
    }
    expect(at0.normal).toEqual(v3(0, 1, 0));
    // rotated by -90° into the camera frame
    expect(at90.normal.x).toBeCloseTo(1, 6);
    expect(at90.normal.y).toBeCloseTo(0, 6);
    expect(at90.normal.z).toBeCloseTo(0, 6);
  });
});

describe("blob shadows (#347)", () => {
  it("projectFloorEllipse maps a world circle to an axis-aligned screen ellipse at any yaw", () => {
    for (const orientationDeg of [0, 45, 90]) {
      const proj = projectFloorEllipse(1000, 2000, 300, 300, 30, orientationDeg);
      expect(proj.radiusX).toBeCloseTo(300 * Math.sqrt(1.5), 6);
      expect(proj.radiusY).toBeCloseTo(300 * Math.sqrt(0.5), 6);
      // axis-aligned: rotation ≈ 0 (mod π — the eigenvector sign is arbitrary)
      expect(Math.abs(Math.sin(proj.rotation))).toBeCloseTo(0, 6);
    }
  });

  it("projectFloorEllipse centers the ellipse at the projected plan position", () => {
    const proj = projectFloorEllipse(1000, 2000, 300, 300, 0, 0);
    const expected = projectIso(v3(1000, 2000, 0));
    expect(proj.center.x).toBeCloseTo(expected.x, 6);
    expect(proj.center.y).toBeCloseTo(expected.y, 6);
  });

  it("projectFloorEllipse keeps an elongated footprint elongated", () => {
    const proj = projectFloorEllipse(0, 0, 2000, 500, 0, 0);
    expect(proj.radiusX).toBeGreaterThan(proj.radiusY * 3);
  });

  it("projectScene sorts shadows after the floor and before the object standing on them", () => {
    const floor = face(
      "room-floor",
      v3(0, 0, 1),
      [v3(0, 0, 0), v3(4000, 0, 0), v3(4000, 4000, 0), v3(0, 4000, 0)],
      "floor",
    );
    const top = face(
      "object-top",
      v3(0, 0, 1),
      [v3(900, 900, 500), v3(1100, 900, 500), v3(1100, 1100, 500), v3(900, 1100, 500)],
      "obj",
    );
    const shapes = projectScene([floor, top], [], 0, [
      { id: "obj-shadow", x: 1000, y: 1000, radiusXMm: 200, radiusYMm: 200, rotationDeg: 0 },
    ]);
    const kinds = shapes.map((s) => s.kind);
    expect(kinds[0]).toBe("polygon"); // the room floor draws first (rank 0)
    expect(kinds.indexOf("shadow")).toBeGreaterThan(0);
    expect(kinds.indexOf("shadow")).toBeLessThan(kinds.length - 1); // object top last
    const shadow = shapes.find((s) => s.kind === "shadow");
    if (!shadow || shadow.kind !== "shadow") throw new Error("expected a shadow shape");
    expect(shadow.id).toBe("obj-shadow");
    // plan depth at z = 0 in the camera frame
    expect(shadow.sortKey).toBeCloseTo(2000, 6);
  });

  it("buildScene3d adds a blob shadow per seat and on-stage element, none off-stage", () => {
    const state = createEmptyStagePlanState("Test");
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
        onStage: false,
      },
    ] as typeof state.elements;
    const scene = buildScene3d(state);
    const ids = scene.shadows.map((s) => s.id);
    // 24 default armchairs + the on-stage prop; the off-stage character: none
    expect(ids).toHaveLength(25);
    expect(ids).toContain("prop-1-shadow");
    expect(ids).not.toContain("char-1-shadow");
    const prop = scene.shadows.find((s) => s.id === "prop-1-shadow")!;
    expect(prop.x).toBe(2000);
    expect(prop.y).toBe(2000);
    expect(prop.radiusXMm).toBeCloseTo(400 * 1.15, 6);
    expect(prop.radiusYMm).toBeCloseTo(300 * 1.15, 6);
  });

  it("buildScene3d exposes catalog specular materials and matte defaults", () => {
    const state = createEmptyStagePlanState("Test");
    const cfg = createConfiguration({
      name: "Candelabra",
      visualId: "prop-candelabra",
      widthMm: 400,
      heightMm: 400,
    });
    state.elements = [
      {
        id: "prop-1",
        kind: "prop",
        label: "Candelabra",
        xMm: 2000,
        yMm: 2000,
        layer: "props",
        widthMm: 400,
        heightMm: 400,
        configurations: [cfg],
        activeConfigurationId: cfg.id,
      },
    ] as typeof state.elements;
    const scene = buildScene3d(state);
    // candelabra metal: specular finish on the first primitive's faces
    expect(scene.materialOf("prop-1#0")).toEqual({ specular: 0.35, shininess: 48 });
    // flames are sphere billboards: no face material
    expect(scene.materialOf("prop-1#3")).toEqual({});
    // walls and unconfigured faces stay matte
    const wall = scene.faces.find((f) => f.kind === "wall-top")!;
    expect(scene.materialOf(wall.id)).toEqual({});
  });
});
