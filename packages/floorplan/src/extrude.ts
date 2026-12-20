/**
 * Extrusion of the 2D floorplan model into render-agnostic 3D geometry
 * (#330 phase 4, ISOMETRIC_3D_PLAN.md milestone 1).
 *
 * Walls become box prisms (center-line + thickness + height), rooms become
 * floor polygons at z = 0. Output is plain vertex/face arrays with wall and
 * room ids preserved, so any renderer (three.js, 2D canvas isometric
 * projection, ...) can consume it and map faces back for picking.
 *
 * Corner joints: room polygons and wall center-lines meet at shared
 * vertices, so naive per-wall boxes leave notches at outer corners.
 * `extrudeScene` extends each wall end by half its thickness when another
 * wall shares that vertex, which fills 90° corners exactly and angled
 * corners approximately (overlap hidden inside the joint). True mitered
 * cuts remain future work.
 */

import { crossVec, dist, normalizeVec, perpVec, polygonSignedArea, type Vec2 } from "./geometry.ts";
import type { Floorplan, Room, Wall } from "./floorplan.ts";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ExtrudedFaceKind =
  | "wall-top"
  | "wall-side"
  | "wall-bottom"
  | "room-floor"
  | "floor-marking"
  | "object-top"
  | "object-side"
  | "object-bottom";

export interface ExtrudedFace {
  kind: ExtrudedFaceKind;
  /** wall id for wall faces, room id for floors — picking/highlighting */
  id: string;
  /** polygon vertices, counter-clockwise seen from outside */
  vertices: Vec3[];
  /** unit outward normal */
  normal: Vec3;
}

/** Default wall height when a wall carries none (mm). */
export const DEFAULT_WALL_HEIGHT_MM = 2500;

/** -0 normalizes to +0 so deep-equality checks and JSON output stay clean */
const n0 = (v: number): number => (v === 0 ? 0 : v);

const vec3 = (x: number, y: number, z: number): Vec3 => ({ x: n0(x), y: n0(y), z: n0(z) });

const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

const sub3 = (a: Vec3, b: Vec3): Vec3 => vec3(a.x - b.x, a.y - b.y, a.z - b.z);

const centroid3 = (points: Vec3[]): Vec3 => {
  const sum = points.reduce((acc, p) => vec3(acc.x + p.x, acc.y + p.y, acc.z + p.z), vec3(0, 0, 0));
  return vec3(sum.x / points.length, sum.y / points.length, sum.z / points.length);
};

/** Newell's method: robust unit normal for a (planar) polygon. */
function polygonNormal(vertices: Vec3[]): Vec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i];
    const q = vertices[(i + 1) % vertices.length];
    nx += (p.y - q.y) * (p.z + q.z);
    ny += (p.z - q.z) * (p.x + q.x);
    nz += (p.x - q.x) * (p.y + q.y);
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return vec3(nx / len, ny / len, nz / len);
}

/** Reverse winding + negate the normal so it points away from `inside`. */
function orientOutward(
  vertices: Vec3[],
  normal: Vec3,
  inside: Vec3,
): { vertices: Vec3[]; normal: Vec3 } {
  const outward = sub3(centroid3(vertices), inside);
  if (dot3(normal, outward) >= 0) return { vertices, normal };
  return {
    vertices: [...vertices].reverse(),
    normal: vec3(-normal.x, -normal.y, -normal.z),
  };
}

export interface WallPrismOptions {
  /** lengthen the center-line at end a (corner joint filling) */
  extendA?: number;
  /** lengthen the center-line at end b */
  extendB?: number;
  /** height used when the wall carries none */
  defaultHeight?: number;
}

/** Assemble the 6 faces of a box from its bottom/top rings (4 corners each). */
function boxFaces(
  id: string,
  bottom: Vec3[],
  top: Vec3[],
  kinds: { bottom: ExtrudedFaceKind; top: ExtrudedFaceKind; side: ExtrudedFaceKind },
): ExtrudedFace[] {
  const center = centroid3([...bottom, ...top]);
  const face = (kind: ExtrudedFaceKind, vertices: Vec3[]): ExtrudedFace => {
    const oriented = orientOutward(vertices, polygonNormal(vertices), center);
    return { kind, id, vertices: oriented.vertices, normal: oriented.normal };
  };
  const [b1, b2, b3, b4] = bottom;
  const [t1, t2, t3, t4] = top;
  return [
    face(kinds.bottom, [b1, b2, b3, b4]),
    face(kinds.top, [t1, t2, t3, t4]),
    face(kinds.side, [b1, b2, t2, t1]),
    face(kinds.side, [b2, b3, t3, t2]),
    face(kinds.side, [b3, b4, t4, t3]),
    face(kinds.side, [b4, b1, t1, t4]),
  ];
}

/**
 * Box prism for one wall. Returns the 6 faces (bottom, top, 4 sides) with
 * outward-oriented windings and normals. Degenerate walls (a ≈ b) yield no
 * faces.
 */
export function wallToPrism<T>(wall: Wall<T>, options: WallPrismOptions = {}): ExtrudedFace[] {
  const dir = { x: wall.b.x - wall.a.x, y: wall.b.y - wall.a.y };
  const len = Math.hypot(dir.x, dir.y);
  if (len < 1e-9) return [];
  const d = normalizeVec(dir);
  const n = perpVec(d);
  const ht = wall.thickness / 2;
  const h = wall.height ?? options.defaultHeight ?? DEFAULT_WALL_HEIGHT_MM;
  const extA = options.extendA ?? 0;
  const extB = options.extendB ?? 0;

  const aExt = { x: wall.a.x - d.x * extA, y: wall.a.y - d.y * extA };
  const bExt = { x: wall.b.x + d.x * extB, y: wall.b.y + d.y * extB };
  const corner = (p: Vec2, sign: number, z: number): Vec3 =>
    vec3(p.x + n.x * ht * sign, p.y + n.y * ht * sign, z);

  const bottom = [corner(aExt, 1, 0), corner(bExt, 1, 0), corner(bExt, -1, 0), corner(aExt, -1, 0)];
  const top = bottom.map((p) => vec3(p.x, p.y, h));
  return boxFaces(wall.id, bottom, top, {
    bottom: "wall-bottom",
    top: "wall-top",
    side: "wall-side",
  });
}

export interface BoxPrismOptions {
  id: string;
  /** footprint center (plan mm) */
  cx: number;
  cy: number;
  width: number;
  depth: number;
  height: number;
  /** rotation around the center, degrees (plan convention: y down) */
  rotationDeg?: number;
  /** base elevation, default 0 */
  z0?: number;
}

/** Axis-aligned (optionally rotated) box — props, seats, furniture (#330 phase 4). */
export function boxPrism(o: BoxPrismOptions): ExtrudedFace[] {
  const rot = ((o.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hw = o.width / 2;
  const hd = o.depth / 2;
  const z0 = o.z0 ?? 0;
  const corner = (sx: number, sy: number, z: number): Vec3 => {
    const lx = sx * hw;
    const ly = sy * hd;
    return vec3(o.cx + lx * cos - ly * sin, o.cy + lx * sin + ly * cos, z);
  };
  const bottom = [corner(-1, -1, z0), corner(1, -1, z0), corner(1, 1, z0), corner(-1, 1, z0)];
  const top = bottom.map((p) => vec3(p.x, p.y, z0 + o.height));
  return boxFaces(o.id, bottom, top, {
    bottom: "object-bottom",
    top: "object-top",
    side: "object-side",
  });
}

export interface CylinderPrismOptions {
  id: string;
  cx: number;
  cy: number;
  radius: number;
  height: number;
  /** number of side facets, default 8 */
  sides?: number;
  z0?: number;
}

/**
 * n-gon prism — character bodies (#330 phase 4). Top + side faces only:
 * the bottom is never visible from above and backface culling drops it.
 */
export function cylinderPrism(o: CylinderPrismOptions): ExtrudedFace[] {
  const sides = Math.max(3, o.sides ?? 8);
  const z0 = o.z0 ?? 0;
  const z1 = z0 + o.height;
  const ring = (z: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (2 * Math.PI * i) / sides;
      return vec3(o.cx + o.radius * Math.cos(a), o.cy + o.radius * Math.sin(a), z);
    });
  const bottom = ring(z0);
  const top = ring(z1);
  const center = vec3(o.cx, o.cy, (z0 + z1) / 2);
  const face = (kind: ExtrudedFaceKind, vertices: Vec3[]): ExtrudedFace => {
    const oriented = orientOutward(vertices, polygonNormal(vertices), center);
    return { kind, id: o.id, vertices: oriented.vertices, normal: oriented.normal };
  };
  const faces: ExtrudedFace[] = [face("object-top", top)];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    faces.push(face("object-side", [bottom[i], bottom[j], top[j], top[i]]));
  }
  return faces;
}

export interface ConePrismOptions {
  id: string;
  cx: number;
  cy: number;
  radius: number;
  height: number;
  /** number of side facets, default 8 */
  sides?: number;
  /**
   * "up": base ring at z0, apex at z0 + height (base face points down).
   * "down" (inverted cone): apex at z0, base ring at z0 + height (base face
   * points up — the shoulders plane of a character body, #330 phase 5).
   */
  apex: "up" | "down";
  z0?: number;
}

/**
 * Cone — character bodies (inverted), noses, hat crowns (#330 phase 5).
 * Faces: the n-gon base + n triangular sides, outward-oriented like the
 * other prisms. Degenerate cones (no radius/height) yield no faces.
 */
export function conePrism(o: ConePrismOptions): ExtrudedFace[] {
  const sides = Math.max(3, o.sides ?? 8);
  const z0 = o.z0 ?? 0;
  if (o.radius <= 0 || o.height <= 0) return [];
  const zBase = o.apex === "up" ? z0 : z0 + o.height;
  const zApex = o.apex === "up" ? z0 + o.height : z0;
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (2 * Math.PI * i) / sides;
    return vec3(o.cx + o.radius * Math.cos(a), o.cy + o.radius * Math.sin(a), zBase);
  });
  const apex = vec3(o.cx, o.cy, zApex);
  // reference point inside the solid, on the axis
  const inside = vec3(o.cx, o.cy, (zBase + zApex) / 2);
  const face = (kind: ExtrudedFaceKind, vertices: Vec3[]): ExtrudedFace => {
    const oriented = orientOutward(vertices, polygonNormal(vertices), inside);
    return { kind, id: o.id, vertices: oriented.vertices, normal: oriented.normal };
  };
  const faces: ExtrudedFace[] = [face(o.apex === "up" ? "object-bottom" : "object-top", ring)];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    faces.push(face("object-side", [ring[i], ring[j], apex]));
  }
  return faces;
}

/** Floor polygon of a room at z = 0, normal +z, counter-clockwise from above. */
export function roomToFloor<TRoomData>(room: Room<TRoomData>): ExtrudedFace {
  let polygon = room.polygon;
  if (polygonSignedArea(polygon) < 0) polygon = [...polygon].reverse();
  return {
    kind: "room-floor",
    id: room.id,
    vertices: polygon.map((p) => vec3(p.x, p.y, 0)),
    normal: vec3(0, 0, 1),
  };
}

/**
 * Flat floor marking for non-structural delimitations (room separators,
 * stage-front lines — #330 phase 4). A single quad of the given width along
 * the segment, elevated slightly above the floor so the painter's algorithm
 * draws it after the room floor. Counter-clockwise from above, normal +z.
 */
export function floorMarking(id: string, a: Vec2, b: Vec2, width: number, z = 5): ExtrudedFace {
  const dir = normalizeVec({ x: b.x - a.x, y: b.y - a.y });
  const n = perpVec(dir);
  const hw = width / 2;
  const corner = (p: Vec2, sign: number): Vec3 =>
    vec3(p.x + n.x * hw * sign, p.y + n.y * hw * sign, z);
  let vertices = [corner(a, 1), corner(b, 1), corner(b, -1), corner(a, -1)];
  if (polygonSignedArea(vertices.map((v) => ({ x: v.x, y: v.y }))) < 0) {
    vertices = [...vertices].reverse();
  }
  return { kind: "floor-marking", id, vertices, normal: vec3(0, 0, 1) };
}

export interface ExtrudeSceneOptions<TWallData = Record<string, unknown>> {
  defaultHeight?: number;
  /** restrict which walls are extruded (e.g. drop non-structural roles) */
  includeWall?: (wall: Wall<TWallData>) => boolean;
}

/**
 * Extrude a whole floorplan: wall prisms (with corner-joint extension) plus
 * room floors. Wall ends shared with another wall (within the floorplan's
 * welding epsilon) are extended by half the wall thickness so corners fill.
 */
export function extrudeScene<TWallData, TRoomData>(
  floorplan: Floorplan<TWallData, TRoomData>,
  options: ExtrudeSceneOptions<TWallData> = {},
): ExtrudedFace[] {
  const walls = floorplan.getWalls();
  const faces: ExtrudedFace[] = [];
  const sharesVertex = (wall: Wall<TWallData>, p: Vec2): boolean =>
    walls.some(
      (o) =>
        o.id !== wall.id &&
        (dist(o.a, p) <= floorplan.epsilon || dist(o.b, p) <= floorplan.epsilon),
    );
  for (const wall of walls) {
    if (options.includeWall && !options.includeWall(wall)) continue;
    const ht = wall.thickness / 2;
    faces.push(
      ...wallToPrism(wall, {
        extendA: sharesVertex(wall, wall.a) ? ht : 0,
        extendB: sharesVertex(wall, wall.b) ? ht : 0,
        defaultHeight: options.defaultHeight,
      }),
    );
  }
  for (const room of floorplan.getRooms()) {
    faces.push(roomToFloor(room));
  }
  return faces;
}

export interface OccludedWallOptions<TWallData = Record<string, unknown>> {
  /** full 3D view direction (scene → camera), e.g. { x: 1, y: 1, z: 1 } */
  viewDir: Vec3;
  /** sight-line targets that must stay visible: plan position + top height */
  occludees?: { x: number; y: number; z: number }[];
  /** walls to ignore as occluders (non-structural markings...) */
  includeWall?: (wall: Wall<TWallData>) => boolean;
}

/**
 * Plan distance along `u` at which the ray from `o` hits the wall
 * center-line, or null when it misses (parallel, behind, or out of segment).
 */
function raySegmentHit(o: Vec2, u: Vec2, wall: Wall<unknown>): number | null {
  const d = { x: wall.b.x - wall.a.x, y: wall.b.y - wall.a.y };
  const denom = crossVec(u, d);
  if (Math.abs(denom) < 1e-9) return null;
  const ao = { x: wall.a.x - o.x, y: wall.a.y - o.y };
  const t = crossVec(ao, d) / denom;
  const r = crossVec(ao, u) / denom;
  if (t <= 0 || r < 0 || r > 1) return null;
  return t;
}

/**
 * Dollhouse cutaway (#330 phase 4): ids of the walls that stand between the
 * camera and what it should see, so a renderer can drop them. A wall is
 * hidden when:
 * - every derived room it bounds lies on the far side from the camera (it
 *   hides the floor strip behind it), or
 * - the sight line from an occludee's top towards the camera crosses it
 *   below the wall top (it hides that prop/character/seat).
 *
 * Walls bounding no derived room and hiding no occludee are kept. A
 * top-down view (no horizontal component) hides nothing. Approximations:
 * room side is tested with the room centroid, and sight lines use wall
 * center-lines (thickness ignored).
 */
export function occludedWallIds<TWallData, TRoomData>(
  floorplan: Floorplan<TWallData, TRoomData>,
  options: OccludedWallOptions<TWallData>,
): Set<string> {
  const hidden = new Set<string>();
  const horiz = Math.hypot(options.viewDir.x, options.viewDir.y);
  if (horiz < 1e-9) return hidden;
  const u = { x: options.viewDir.x / horiz, y: options.viewDir.y / horiz };
  /** height gained per plan unit travelled along u */
  const slope = options.viewDir.z / horiz;
  const rooms = floorplan.getRooms();
  const walls = floorplan.getWalls().filter((w) => options.includeWall?.(w) ?? true);

  for (const wall of walls) {
    const dir = normalizeVec({ x: wall.b.x - wall.a.x, y: wall.b.y - wall.a.y });
    const h = wall.height ?? DEFAULT_WALL_HEIGHT_MM;
    const camSide = Math.sign(crossVec(dir, u));
    if (camSide !== 0) {
      const adjacent = rooms.filter((r) => r.wallIds.includes(wall.id));
      const allFar =
        adjacent.length > 0 &&
        adjacent.every(
          (r) =>
            Math.sign(crossVec(dir, { x: r.centroid.x - wall.a.x, y: r.centroid.y - wall.a.y })) ===
            -camSide,
        );
      if (allFar) {
        hidden.add(wall.id);
        continue;
      }
    }
    for (const o of options.occludees ?? []) {
      const t = raySegmentHit(o, u, wall);
      if (t !== null && o.z + t * slope < h) {
        hidden.add(wall.id);
        break;
      }
    }
  }
  return hidden;
}
