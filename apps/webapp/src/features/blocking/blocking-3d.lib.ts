/**
 * Isometric 3D view geometry for the blocking feature (#330 phase 4).
 *
 * Renderer decision (ISOMETRIC_3D_PLAN.md options A/B): 2D canvas isometric
 * projection + painter's algorithm, no WebGL and no new dependency. The
 * package's extrude output is plain vertex/face arrays, so a three.js
 * renderer (option A) can replace this projection later without touching
 * the geometry. Pure functions only — unit-tested without a canvas.
 */

import {
  boxPrism,
  cylinderPrism,
  DEFAULT_WALL_HEIGHT_MM,
  dist,
  extrudeScene,
  floorMarking,
  occludedWallIds,
  type ExtrudedFace,
  type ExtrudedFaceKind,
  type Vec2,
  type Vec3,
  type Wall,
} from "@marivo/floorplan";
import {
  activeConfiguration,
  ARMCHAIR_SIZE_MM,
  openingSpanMm,
  openingsOf,
} from "./stage-state.lib";
import { toPackageFloorplan, type EditorFloorplan, type WallPayload } from "./floorplan-bridge.lib";
import {
  DEFAULT_CHARACTER_VISUAL_ID,
  DEFAULT_PROP_VISUAL_ID,
  findVisual,
  type VisualLibraryItem,
} from "./blocking-visuals.lib";
import {
  emitModel,
  hexToRgb,
  ITEM_MODELS,
  SEAT_MODEL,
  type Billboard,
  type ModelEmission,
} from "./blocking-models.lib";
import type { ElementConfiguration, StageOpening, StagePlanState } from "./stage-plan.models";
import type { Pose } from "./blocking.models";

/** view direction (equal components, per the plan) and light direction */
const VIEW = { x: 1, y: 1, z: 1 };
const LIGHT = { x: -0.35, y: -0.5, z: 0.79 };

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);

/** isometric projection: screen x grows with (x - y), screen y with (x + y) minus z */
export function projectIso(p: Vec3): { x: number; y: number } {
  return { x: (p.x - p.y) * COS30, y: (p.x + p.y) * SIN30 - p.z };
}

/** depth along the view direction: larger means closer to the viewer */
export function depthOf(p: Vec3): number {
  return p.x + p.y + p.z;
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Rotate a point around the vertical (z) axis, plan convention (same matrix
 * as boxPrism's yaw). Used to move the camera around the scene: points are
 * rotated by -orientationDeg into the camera frame before projecting.
 */
export function rotatePlanVec(p: Vec3, deg: number): Vec3 {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos, z: p.z };
}

const normalize = (v: Vec3): Vec3 => {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
};

/**
 * A scene face: the package's extruded face plus optional renderer hints.
 * `strokeEdges` lists the vertex-index pairs to outline (subdivided cells:
 * only the edges on the original face boundary).
 */
export type SceneFace = ExtrudedFace & { strokeEdges?: [number, number][] };

export interface ProjectedPolygon {
  kind: "polygon";
  id: string;
  faceKind: ExtrudedFace["kind"];
  points: { x: number; y: number }[];
  /** mean vertex depth — painter's algorithm sorts ascending (farthest first) */
  depth: number;
  normal: Vec3;
  /**
   * vertex-index pairs to stroke (subdivided cells only): the edges lying on
   * the original face boundary. Interior cell edges are not stroked, so a
   * subdivided prop keeps its original outline without a visible mesh.
   * Absent on non-subdivided faces (full outline stroked).
   */
  strokeEdges?: [number, number][];
  /** painter's sort key (walls: plan depth only, see projectScene) */
  sortKey: number;
}

export interface ProjectedCircle {
  kind: "circle";
  id: string;
  center: { x: number; y: number };
  /** world-unit radius; orthographic projection keeps spheres circular */
  radius: number;
  depth: number;
  /** painter's sort key (same as depth for billboards) */
  sortKey: number;
}

export type ProjectedShape = ProjectedPolygon | ProjectedCircle;

/**
 * Backface-cull polygons against the view direction, project them, merge in
 * circle billboards, and sort farthest-first for the painter's algorithm.
 */
/**
 * Backface-cull polygons against the view direction, project them, merge in
 * circle billboards, and sort farthest-first for the painter's algorithm.
 *
 * `orientationDeg` yaws the camera around the scene (0 = front-right corner,
 * 90 = front-left side): geometry is rotated by -orientationDeg into the
 * camera frame before projecting, culling and depth-sorting, so the default
 * projection math applies unchanged. Normals are stored in the camera frame
 * too, keeping the fixed light consistent for the viewer.
 */
export function projectScene(
  faces: SceneFace[],
  billboards: Billboard[] = [],
  orientationDeg = 0,
): ProjectedShape[] {
  const view = normalize(VIEW);
  const toCamera = (p: Vec3): Vec3 => rotatePlanVec(p, -orientationDeg);
  const polygons: ProjectedPolygon[] = faces
    .map((f) => ({ face: f, normal: toCamera(f.normal) }))
    .filter(({ normal }) => dot(normal, view) > 0)
    .map(({ face: f, normal }) => {
      const cam = f.vertices.map(toCamera);
      const depth = cam.reduce((s, v) => s + depthOf(v), 0) / cam.length;
      // Walls sort by PLAN depth only (z ignored). At any shared screen
      // pixel a wall point Q and an object point P satisfy Q = P + s*view
      // with s = -dot(P-W, n)/dot(view, n): for a backdrop wall (kept by the
      // cutaway, dot(view, n) > 0) and an object in front of its plane,
      // s < 0, so the wall's plan key is always smaller at shared columns —
      // a pure plan key orders walls against objects EXACTLY, where the
      // z-boosted mean depth wrongly let a tall wall cover props in front
      // of it (#330). Objects behind a wall are removed by the cutaway.
      const isWall = f.kind === "wall-top" || f.kind === "wall-side";
      const sortKey = isWall ? cam.reduce((s, v) => s + v.x + v.y, 0) / cam.length : depth;
      return {
        kind: "polygon" as const,
        id: f.id,
        faceKind: f.kind,
        points: cam.map(projectIso),
        depth,
        normal,
        strokeEdges: f.strokeEdges,
        sortKey,
      };
    });
  const circles: ProjectedCircle[] = billboards.map((b) => {
    const center = toCamera(b.center);
    return {
      kind: "circle" as const,
      id: b.id,
      center: projectIso(center),
      radius: b.radius,
      depth: depthOf(center),
      sortKey: depthOf(center),
    };
  });
  // Painter's algorithm: area floors are the ground plane (z = 0) and
  // nothing renders below them, so they always draw FIRST; everything else
  // sorts by depth. Sorting floors by their mean vertex depth instead made
  // a large floor (mean = area center) draw AFTER objects standing in its
  // far half, painting the floor over them — which objects land in the far
  // half depends on the camera yaw, so the clipping appeared when the
  // orientation changed (#330).
  const rank = (s: ProjectedShape): number =>
    s.kind === "polygon" && s.faceKind === "room-floor" ? 0 : 1;
  return [...polygons, ...circles].sort((a, b) => rank(a) - rank(b) || a.sortKey - b.sortKey);
}

/**
 * Subdivide large faces into smaller triangles (#330). The painter's
 * algorithm sorts faces by mean vertex depth, so a single large face is
 * ordered against other geometry by its CENTER depth: a character
 * intersecting a large prop could be drawn behind the whole prop, and a
 * prop standing in front of a tall wall could be covered by it (the wall's
 * mean height outweighs the prop's). Smaller faces sort locally — in plan
 * AND in height — so only the parts genuinely nearer cover what is behind.
 *
 * - object faces: subdivided when their plan footprint is large (>= 1200mm);
 *   small props and character cones sort fine and stay whole.
 * - wall faces (top/side): subdivided when their depth extent is large,
 *   because a tall wall's mean height is what wrongly outweighs props.
 * - floors draw first anyway (rank 0) and bottoms are backface-culled.
 *
 * Each cell keeps the original id, kind and normal, so coloring and culling
 * are unchanged; `strokeEdges` marks the cells' edges lying on the original
 * face boundary so the outline is preserved without a visible mesh.
 * Fan-triangulated, then 1->4 midpoint splits until edges are small enough
 * (depth-capped).
 */
export function subdivideLargeFaces(
  faces: SceneFace[],
  maxEdgeMm = 600,
  maxDepth = 3,
  wallMaxEdgeMm = 300,
): SceneFace[] {
  const edgeLen = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const longestEdge = (t: Vec3[]) =>
    Math.max(edgeLen(t[0], t[1]), edgeLen(t[1], t[2]), edgeLen(t[2], t[0]));
  const mid = (a: Vec3, b: Vec3): Vec3 => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
  });
  /** 1->4 midpoint split; winding (and thus the normal) is preserved */
  const split4 = (t: Vec3[]): Vec3[][] => {
    const ab = mid(t[0], t[1]);
    const bc = mid(t[1], t[2]);
    const ca = mid(t[2], t[0]);
    return [
      [t[0], ab, ca],
      [ab, t[1], bc],
      [ca, bc, t[2]],
      [ab, bc, ca],
    ];
  };
  // 3D point-on-segment test (mm coordinates, midpoint splits are exact)
  const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot3 = (u: Vec3, v: Vec3) => u.x * v.x + u.y * v.y + u.z * v.z;
  const crossMag = (u: Vec3, v: Vec3) =>
    Math.hypot(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x);
  const onSegment = (p: Vec3, a: Vec3, b: Vec3): boolean => {
    const ab = sub3(b, a);
    const len2 = dot3(ab, ab);
    if (len2 === 0) return false;
    if (crossMag(ab, sub3(p, a)) > 0.01 * Math.sqrt(len2)) return false;
    const t = dot3(sub3(p, a), ab) / len2;
    return t >= -1e-6 && t <= 1 + 1e-6;
  };

  const out: SceneFace[] = [];
  for (const f of faces) {
    const isWall = f.kind === "wall-top" || f.kind === "wall-side";
    const isObject = f.kind.startsWith("object-") && f.kind !== "object-bottom";
    if ((!isWall && !isObject) || f.vertices.length < 3) {
      out.push(f);
      continue;
    }
    const xs = f.vertices.map((v) => v.x);
    const ys = f.vertices.map((v) => v.y);
    const planExtent = Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    );
    // only large PLAN footprints cause wrong orderings (sort keys grow with
    // x+y); tall-but-narrow faces like character cones and wall ends sort
    // fine and stay whole
    if (planExtent < 1200) {
      out.push(f);
      continue;
    }
    let triangles: { t: Vec3[]; depth: number }[] = [];
    for (let i = 1; i < f.vertices.length - 1; i++) {
      triangles.push({ t: [f.vertices[0], f.vertices[i], f.vertices[i + 1]], depth: 0 });
    }
    const done: Vec3[][] = [];
    if (isWall && f.vertices.length === 4) {
      // walls sort by plan depth only, so cells need plan locality, not
      // height locality: cut the quad into full-height strips along its long
      // plan axis (cheap: 2 triangles per strip)
      const [v0, v1, v2, v3] = f.vertices;
      const planLen = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y);
      const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => ({
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        z: a.z + (b.z - a.z) * u,
      });
      const e01 = planLen(v0, v1);
      const e12 = planLen(v1, v2);
      const e23 = planLen(v2, v3);
      const e30 = planLen(v3, v0);
      const strips: Vec3[][] = [];
      if (Math.max(e01, e23) >= Math.max(e12, e30)) {
        const n = Math.max(1, Math.ceil(Math.max(e01, e23) / wallMaxEdgeMm));
        for (let i = 0; i < n; i++) {
          const u0 = i / n;
          const u1 = (i + 1) / n;
          strips.push([lerp3(v0, v1, u0), lerp3(v0, v1, u1), lerp3(v3, v2, u1), lerp3(v3, v2, u0)]);
        }
      } else {
        const n = Math.max(1, Math.ceil(Math.max(e12, e30) / wallMaxEdgeMm));
        for (let i = 0; i < n; i++) {
          const u0 = i / n;
          const u1 = (i + 1) / n;
          strips.push([lerp3(v1, v2, u0), lerp3(v1, v2, u1), lerp3(v0, v3, u1), lerp3(v0, v3, u0)]);
        }
      }
      for (const q of strips) {
        done.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
      }
    } else if (isWall) {
      // n-gon wall face: bisect the longest PLAN edge (vertical strips)
      const planLen = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y);
      while (triangles.length > 0 && done.length < 512) {
        const { t } = triangles.pop()!;
        const edges: [number, number][] = [
          [0, 1],
          [1, 2],
          [2, 0],
        ];
        let split = -1;
        let longest = wallMaxEdgeMm;
        edges.forEach(([i, j], k) => {
          const l = planLen(t[i], t[j]);
          if (l > longest) {
            longest = l;
            split = k;
          }
        });
        if (split < 0) {
          done.push(t);
          continue;
        }
        const [i, j] = edges[split];
        const k = 3 - i - j;
        const m = mid(t[i], t[j]);
        // both halves keep the original winding
        triangles.push({ t: [t[i], m, t[k]], depth: 0 }, { t: [m, t[j], t[k]], depth: 0 });
      }
      done.push(...triangles.map(({ t }) => t));
    } else {
      while (triangles.length > 0) {
        const { t, depth } = triangles.pop()!;
        if (depth >= maxDepth || longestEdge(t) <= maxEdgeMm) {
          done.push(t);
          continue;
        }
        for (const sub of split4(t)) triangles.push({ t: sub, depth: depth + 1 });
      }
    }
    // original polygon edges, to detect which cell edges lie on the outline
    const origEdges: [Vec3, Vec3][] = f.vertices.map((v, i) => [
      v,
      f.vertices[(i + 1) % f.vertices.length],
    ]);
    for (const t of done) {
      const strokeEdges: [number, number][] = [];
      (
        [
          [0, 1],
          [1, 2],
          [2, 0],
        ] as [number, number][]
      ).forEach(([i, j]) => {
        if (origEdges.some(([a, b]) => onSegment(t[i], a, b) && onSegment(t[j], a, b))) {
          strokeEdges.push([i, j]);
        }
      });
      out.push({ ...f, vertices: t, strokeEdges });
    }
  }
  return out;
}

/** flat shading: ambient + diffuse against a fixed light, as an rgb() string */ export function shade(
  normal: Vec3,
  base: [number, number, number],
): string {
  const light = normalize(LIGHT);
  const diffuse = Math.max(0, dot(normal, light));
  const k = 0.45 + 0.55 * diffuse;
  const [r, g, b] = base.map((c) => Math.round(Math.min(255, c * k)));
  return `rgb(${r},${g},${b})`;
}

/** One shape of a top-down projected model emission (#339). */
export type TopDownShape =
  | { kind: "polygon"; id: string; points: number[]; fill: string; z: number }
  | { kind: "circle"; id: string; x: number; y: number; r: number; fill: string; z: number };

/**
 * Top-down orthographic projection of a model emission (#339): the 2D view
 * renders the SAME models as the 3D view, just projected along -z. Only
 * upward-facing faces are visible from directly above (normal.z > 0) — side
 * faces project to degenerate lines and bottom faces are hidden — so they
 * become filled polygons; sphere billboards become circles. Faces keep the
 * 3D flat shading (same light), and shapes are painter-sorted by height,
 * lowest first, so higher parts (backrest, head) draw over lower ones.
 */
export function projectEmissionTopDown(emission: ModelEmission): TopDownShape[] {
  const shapes: TopDownShape[] = [];
  for (const face of emission.faces) {
    if (face.normal.z <= 0.05) continue;
    const base = emission.colors.get(face.id) ?? [128, 128, 128];
    const points: number[] = [];
    let zSum = 0;
    for (const v of face.vertices) {
      points.push(v.x, v.y);
      zSum += v.z;
    }
    shapes.push({
      kind: "polygon",
      id: face.id,
      points,
      fill: shade(face.normal, base),
      z: zSum / face.vertices.length,
    });
  }
  for (const b of emission.billboards) {
    const base = emission.circleColors.get(b.id) ?? [128, 128, 128];
    shapes.push({
      kind: "circle",
      id: b.id,
      x: b.center.x,
      y: b.center.y,
      r: b.radius,
      fill: shade({ x: 0, y: 0, z: 1 }, base),
      z: b.center.z,
    });
  }
  return shapes.sort((p, q) => p.z - q.z);
}

export interface FitTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** fit projected points into a viewport with a margin, preserving aspect */
export function fitProjection(
  points: { x: number; y: number }[],
  width: number,
  height: number,
  margin = 24,
): FitTransform {
  if (points.length === 0 || width <= 0 || height <= 0) return { scale: 1, offsetX: 0, offsetY: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const w = Math.max(1e-6, maxX - minX);
  const h = Math.max(1e-6, maxY - minY);
  const scale = Math.min((width - 2 * margin) / w, (height - 2 * margin) / h);
  return {
    scale,
    offsetX: (width - w * scale) / 2 - minX * scale,
    offsetY: (height - h * scale) / 2 - minY * scale,
  };
}

/** base colors per face kind / object role (RGB tuples for shade()) */
export const SCENE_COLORS = {
  wall: [224, 224, 224] as [number, number, number],
  floorDefault: [247, 243, 234] as [number, number, number],
  floorMaterials: {
    parquet: [200, 169, 126],
    concrete: [156, 163, 175],
    stageBlack: [55, 65, 81],
  } as Record<string, [number, number, number]>,
  prop: [249, 115, 22] as [number, number, number],
  character: [59, 130, 246] as [number, number, number],
  characterHead: [255, 255, 255] as [number, number, number],
  seat: [185, 28, 28] as [number, number, number],
  /** floor markings: light grey dashes (area separators), darker stage front */
  marking: [209, 213, 219] as [number, number, number],
  markingStrong: [107, 114, 128] as [number, number, number],
  markingCurtain: [185, 28, 28] as [number, number, number], // velvet red (#356)
};

/** default heights (mm) for the fallback shapes of unmodeled visuals */
export const OBJECT_HEIGHTS = {
  prop: 1000,
  characterBody: 1400,
  characterHeadRadius: 250,
} as const;

/** floor marking geometry, mirroring the 2D editor look (#330 phase 4) */
const MARKING_WIDTH_MM = 50;
const SEPARATOR_DASH_MM = 300;
const SEPARATOR_GAP_MM = 150;

/** wall roles that are non-structural delimitations, not 3D walls */
const MARKING_ROLES = new Set(["separator", "stageFront"]);

const isMarkingWall = (w: Wall<WallPayload>): boolean => {
  const role = w.data?.style?.role;
  return (
    (typeof role === "string" && MARKING_ROLES.has(role)) || w.data?.semantics?.type === "curtain"
  );
};

/** split a segment into [on, off] dash pairs, mirroring the 2D dashed line */
export function dashSegments(a: Vec2, b: Vec2, dash: number, gap: number): [Vec2, Vec2][] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9 || dash <= 0) return [];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const segments: [Vec2, Vec2][] = [];
  for (let s = 0; s < len; s += dash + gap) {
    const e = Math.min(s + dash, len);
    segments.push([
      { x: a.x + ux * s, y: a.y + uy * s },
      { x: a.x + ux * e, y: a.y + uy * e },
    ]);
  }
  return segments;
}

export interface Scene3d {
  faces: SceneFace[];
  billboards: Billboard[];
  /** base color per face (walls share one, floors per area material…) */
  colorOf: (id: string, kind: ExtrudedFace["kind"]) => [number, number, number];
  circleColorOf: (id: string) => [number, number, number];
}

/** kind default colors when neither configuration nor catalog provides one */
export const KIND_DEFAULT_COLORS: Record<string, [number, number, number]> = {
  character: SCENE_COLORS.character,
  prop: SCENE_COLORS.prop,
};

/**
 * Resolve a model primitive's color (#330 phase 5): configuration param
 * value, then the configuration's legacy color (for the "color" param),
 * then the catalog param default, then the kind default.
 */
export function resolveParamColor(
  param: string,
  cfg: ElementConfiguration | undefined,
  item: VisualLibraryItem,
  kindDefault: [number, number, number],
): [number, number, number] {
  const fromCfg = cfg?.params?.[param];
  if (typeof fromCfg === "string") {
    const rgb = hexToRgb(fromCfg);
    if (rgb) return rgb;
  }
  if (param === "color" && cfg?.color) {
    const rgb = hexToRgb(cfg.color);
    if (rgb) return rgb;
  }
  const catalogDefault = item.params.find((p) => p.key === param)?.default;
  if (typeof catalogDefault === "string") {
    const rgb = hexToRgb(catalogDefault);
    if (rgb) return rgb;
  }
  return kindDefault;
}

/** opening vertical metrics (#330): door gap floor→2100 + lintel above */
export const DOOR_HEIGHT_MM = 2100;
/** window sill 0→900, gap 900→2100, lintel above (same lintel as doors) */
export const WINDOW_SILL_MM = 900;

/** Re-kind boxPrism faces as wall faces: wall color, plan-only sort keys, strip subdivision. */
const asWallKind = (kind: ExtrudedFaceKind): ExtrudedFaceKind =>
  kind === "object-top"
    ? "wall-top"
    : kind === "object-side"
      ? "wall-side"
      : kind === "object-bottom"
        ? "wall-bottom"
        : kind;

/**
 * Extrude one wall carrying openings (#330) as box segments around the gaps:
 * solid full-height segments between the openings, a lintel over each door
 * (gap floor→DOOR_HEIGHT_MM) and a sill + lintel over each window (sill
 * 0→WINDOW_SILL_MM). Wall ends shared with another wall are extended by half
 * the thickness like extrudeScene does, so corners still fill. Overlapping
 * openings are merged by clamping each span against the previous one.
 */
export function emitWallWithOpenings(
  floorplan: EditorFloorplan,
  wall: Wall<WallPayload>,
  openings: StageOpening[],
): ExtrudedFace[] {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9 || openings.length === 0) return [];
  const d = { x: dx / len, y: dy / len };
  const ht = wall.thickness / 2;
  const h = wall.height ?? DEFAULT_WALL_HEIGHT_MM;
  const rotationDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const at = (s: number): Vec2 => ({ x: wall.a.x + d.x * s, y: wall.a.y + d.y * s });

  // corner-joint extension, mirroring extrudeScene
  const walls = floorplan.getWalls();
  const sharesVertex = (p: Vec2): boolean =>
    walls.some(
      (o) =>
        o.id !== wall.id &&
        (dist(o.a, p) <= floorplan.epsilon || dist(o.b, p) <= floorplan.epsilon),
    );
  const extA = sharesVertex(wall.a) ? ht : 0;
  const extB = sharesVertex(wall.b) ? ht : 0;

  // solid segments and opening spans in wall-distance space
  const spans: { s0: number; s1: number; z0: number; z1: number }[] = [];
  let cursor = -extA;
  const sorted = openings
    .map((o) => ({ o, span: openingSpanMm(wall, o) }))
    .sort((p, q) => p.span.startMm - q.span.startMm);
  for (const { o, span } of sorted) {
    const start = Math.max(span.startMm, cursor);
    const end = Math.min(span.endMm, len + extB);
    if (end <= start) continue;
    if (start > cursor) spans.push({ s0: cursor, s1: start, z0: 0, z1: h });
    if (o.kind === "window") {
      const sillTop = Math.min(WINDOW_SILL_MM, h);
      if (sillTop > 0) spans.push({ s0: start, s1: end, z0: 0, z1: sillTop });
    }
    if (h > DOOR_HEIGHT_MM) spans.push({ s0: start, s1: end, z0: DOOR_HEIGHT_MM, z1: h });
    cursor = end;
  }
  if (cursor < len + extB) spans.push({ s0: cursor, s1: len + extB, z0: 0, z1: h });

  // merge adjacent spans with the same vertical range (touching openings
  // share one continuous lintel/sill instead of two abutting boxes)
  const merged: typeof spans = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (prev && prev.s1 === span.s0 && prev.z0 === span.z0 && prev.z1 === span.z1) {
      prev.s1 = span.s1;
    } else {
      merged.push({ ...span });
    }
  }

  const faces: ExtrudedFace[] = [];
  merged.forEach((span, i) => {
    const mid = at((span.s0 + span.s1) / 2);
    const prism = boxPrism({
      id: `${wall.id}-opening-${i}`,
      cx: mid.x,
      cy: mid.y,
      width: span.s1 - span.s0,
      depth: wall.thickness,
      height: span.z1 - span.z0,
      z0: span.z0,
      rotationDeg,
    });
    for (const f of prism) faces.push({ ...f, kind: asWallKind(f.kind) });
  });
  return faces;
}

/**
 * Build the 3D scene from a stage plan state: extruded floorplan (walls +
 * area floors), seats via the armchair model, stage elements via their
 * catalog visual's `model3d` (#330 phase 5 milestone 1) — with the phase-4
 * fallback shapes (box prop, cylinder + sphere character) for unmodeled
 * visuals. View-only: no picking yet (plan milestone 4).
 *
 * Two rendering rules on top of the raw extrusion (#330 phase 4 fixes):
 * - non-structural delimitations (area separators, stage-front lines) are
 *   not extruded as walls: they become flat floor markings, dashed for
 *   separators like in the 2D editor;
 * - dollhouse cutaway: walls standing between the camera and an area floor
 *   or an object (prop/character/seat) are dropped so the stage stays
 *   visible.
 *
 * Timeline playback (#249): `poseByElement` carries the resolved pose of
 * each on-stage element at the playhead (interpolated inside movement
 * cues, kept at the cue's end pose after). Posed elements render — and
 * occlude — at their animated position/rotation, like the 2D view.
 *
 * `orientationDeg` yaws the camera around the scene (0 = front-right corner,
 * 90 = front-left side): the cutaway view direction rotates with it, so the
 * walls dropped are always the ones between the camera and the stage.
 */
export function buildScene3d(
  state: StagePlanState,
  poseByElement?: ReadonlyMap<string, Pose>,
  orientationDeg = 0,
): Scene3d {
  const floorplan = toPackageFloorplan(state.plan.floorplan);
  const billboards: Billboard[] = [];
  const colorById = new Map<string, [number, number, number]>();
  const circleColorById = new Map<string, [number, number, number]>();
  const objectFaces: ExtrudedFace[] = [];
  /** sight-line targets for the cutaway: object tops (plan position + z) */
  const occludees: { x: number; y: number; z: number }[] = [];

  // area floors take their floor material color when set
  for (const area of floorplan.getRooms()) {
    const material = area.data?.floorMaterial;
    if (material && SCENE_COLORS.floorMaterials[material]) {
      colorById.set(area.id, SCENE_COLORS.floorMaterials[material]);
    }
  }

  // seats: armchair model (#330 phase 5)
  for (const obj of state.plan.floorplan.objects) {
    const cx = obj.xMm + obj.widthMm / 2;
    const cy = obj.yMm + obj.heightMm / 2;
    const emission = emitModel(SEAT_MODEL, {
      id: obj.id,
      cx,
      cy,
      widthMm: obj.widthMm,
      heightMm: obj.heightMm,
      rotationDeg: obj.rotationDeg ?? 0,
      refWidthMm: ARMCHAIR_SIZE_MM.width,
      refHeightMm: ARMCHAIR_SIZE_MM.height,
      resolveColor: () => SCENE_COLORS.seat,
    });
    objectFaces.push(...emission.faces);
    billboards.push(...emission.billboards);
    for (const [id, c] of emission.colors) colorById.set(id, c);
    for (const [id, c] of emission.circleColors) circleColorById.set(id, c);
    occludees.push({ x: cx, y: cy, z: emission.topMm });
  }

  // stage elements: catalog model when available, else the fallback shapes
  for (const el of state.elements) {
    if (el.onStage === false) continue;
    const cfg = activeConfiguration(el);
    const w = cfg?.widthMm ?? el.widthMm ?? 800;
    const h = cfg?.heightMm ?? el.heightMm ?? 600;
    // resolved pose at the playhead (#249): animated position/rotation
    const pose = poseByElement?.get(el.id);
    const x = pose?.xMm ?? el.xMm;
    const y = pose?.yMm ?? el.yMm;
    const rotationDeg = pose?.rotationDeg ?? el.rotationDeg ?? 0;
    const kindDefault = KIND_DEFAULT_COLORS[el.kind] ?? SCENE_COLORS.prop;
    const visualId =
      cfg?.visualId ??
      (el.kind === "character" ? DEFAULT_CHARACTER_VISUAL_ID : DEFAULT_PROP_VISUAL_ID);
    const item = findVisual(visualId);
    const model = ITEM_MODELS[visualId];

    if (model && item) {
      const emission = emitModel(model, {
        id: el.id,
        cx: x,
        cy: y,
        widthMm: w,
        heightMm: h,
        rotationDeg,
        refWidthMm: item.defaultWidthMm,
        refHeightMm: item.defaultHeightMm,
        resolveColor: (param) => resolveParamColor(param, cfg, item, kindDefault),
      });
      objectFaces.push(...emission.faces);
      billboards.push(...emission.billboards);
      for (const [id, c] of emission.colors) colorById.set(id, c);
      for (const [id, c] of emission.circleColors) circleColorById.set(id, c);
      occludees.push({ x, y, z: emission.topMm });
      continue;
    }

    // fallback shapes for unmodeled visuals (phase 4)
    if (el.kind === "character") {
      const r = w / 2;
      objectFaces.push(
        ...cylinderPrism({
          id: el.id,
          cx: x,
          cy: y,
          radius: r,
          height: OBJECT_HEIGHTS.characterBody,
          sides: 10,
        }),
      );
      colorById.set(el.id, SCENE_COLORS.character);
      const head: Billboard = {
        id: `${el.id}-head`,
        center: {
          x,
          y,
          z: OBJECT_HEIGHTS.characterBody + OBJECT_HEIGHTS.characterHeadRadius,
        },
        radius: OBJECT_HEIGHTS.characterHeadRadius,
      };
      billboards.push(head);
      circleColorById.set(head.id, SCENE_COLORS.characterHead);
      occludees.push({
        x,
        y,
        z: OBJECT_HEIGHTS.characterBody + 2 * OBJECT_HEIGHTS.characterHeadRadius,
      });
    } else {
      objectFaces.push(
        ...boxPrism({
          id: el.id,
          cx: x,
          cy: y,
          width: w,
          depth: h,
          height: OBJECT_HEIGHTS.prop,
          rotationDeg,
        }),
      );
      colorById.set(el.id, SCENE_COLORS.prop);
      occludees.push({ x, y, z: OBJECT_HEIGHTS.prop });
    }
  }

  // dollhouse cutaway: drop walls between the camera and floors/objects
  const hidden = occludedWallIds(floorplan, {
    viewDir: rotatePlanVec(VIEW, orientationDeg),
    occludees,
    includeWall: (w) => !isMarkingWall(w),
  });

  // walls carrying openings are extruded as segments around the gaps (#330)
  const openings = openingsOf(state);
  const openingWallIds = new Set(openings.map((o) => o.wallId));
  const faces = extrudeScene(floorplan, {
    includeWall: (w) => !isMarkingWall(w) && !hidden.has(w.id) && !openingWallIds.has(w.id),
  });
  for (const wall of floorplan.getWalls()) {
    if (isMarkingWall(wall) || hidden.has(wall.id) || !openingWallIds.has(wall.id)) continue;
    faces.push(
      ...emitWallWithOpenings(
        floorplan,
        wall,
        openings.filter((o) => o.wallId === wall.id),
      ),
    );
  }
  faces.push(...objectFaces);

  // non-structural delimitations as flat floor markings (not 3D walls)
  for (const wall of floorplan.getWalls()) {
    const role = wall.data?.style?.role;
    if (role === "stageFront") {
      const id = `${wall.id}-mark`;
      faces.push(floorMarking(id, wall.a, wall.b, MARKING_WIDTH_MM));
      colorById.set(id, SCENE_COLORS.markingStrong);
    } else if (role === "separator") {
      dashSegments(wall.a, wall.b, SEPARATOR_DASH_MM, SEPARATOR_GAP_MM).forEach(([p, q], i) => {
        const id = `${wall.id}-dash-${i}`;
        faces.push(floorMarking(id, p, q, MARKING_WIDTH_MM));
        colorById.set(id, SCENE_COLORS.marking);
      });
    } else if (wall.data?.semantics?.type === "curtain") {
      // curtain (#356): velvet red dashes, flat on the floor like separators
      dashSegments(wall.a, wall.b, SEPARATOR_DASH_MM, SEPARATOR_GAP_MM).forEach(([p, q], i) => {
        const id = `${wall.id}-curtain-${i}`;
        faces.push(floorMarking(id, p, q, MARKING_WIDTH_MM));
        colorById.set(id, SCENE_COLORS.markingCurtain);
      });
    }
  }

  return {
    // large object faces are subdivided so the painter's algorithm sorts
    // them locally against characters (#330)
    faces: subdivideLargeFaces(faces),
    billboards,
    colorOf: (id, kind) => {
      if (kind === "room-floor") return colorById.get(id) ?? SCENE_COLORS.floorDefault;
      if (kind === "floor-marking") return colorById.get(id) ?? SCENE_COLORS.marking;
      if (kind.startsWith("wall")) return SCENE_COLORS.wall;
      return colorById.get(id) ?? SCENE_COLORS.prop;
    },
    circleColorOf: (id) => circleColorById.get(id) ?? SCENE_COLORS.characterHead,
  };
}
