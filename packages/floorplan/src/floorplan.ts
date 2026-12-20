/**
 * Headless 2D floorplan model: walls with thickness, rooms derived from the
 * wall topology, and editing commands (draw, stretch, split, delete).
 *
 * The model is a clean rewrite inspired by the HomeByMe planner
 * (`BuildingDocument/Building/Level/Structure/Wall.js`, `Room.js` and the
 * `SketcherServices` topology pipeline):
 * - walls are center-line segments with a thickness (and optional height),
 * - rooms are the bounded faces of the wall graph, recomputed after every
 *   mutation,
 * - wall ids survive splits, merges and stretches (maximum-overlap
 *   inheritance, port of `SketcherServices._mergeEdgeID`),
 * - room ids survive mutations by matching shared boundary walls.
 *
 * Walls and rooms carry optional consumer data payloads (generic type
 * parameters, default `Record<string, unknown>`): semantics, materials,
 * names... Payloads travel with the geometry through splits and merges,
 * are preserved across room recomputes via the identity matching, and ride
 * along in `toJSON` snapshots (so undo/redo covers them). Payloads must be
 * JSON-ish (structured-cloneable) values.
 *
 * The library is render-agnostic and unit-agnostic: all coordinates are
 * plain numbers in "plan units" (marivo uses integer millimeters). The
 * `epsilon` option is the welding tolerance in plan units; for
 * millimeter-based plans, values around 0.1-1 work well.
 */

import {
  type Vec2,
  addVec,
  cloneVec,
  dist,
  eqVec,
  segmentLength,
  segmentIsPointOn,
  segmentIsPointExtremity,
  segmentDistanceToPoint,
  polygonCentroid,
} from "./geometry.ts";
import { Sketch, type SketchEdge } from "./topology.ts";

/** Deep clone for JSON-ish payload values (no library dependency). */
function cloneData<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneData(item)) as T;
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, cloneData(v)])) as T;
  }
  return value;
}

/** Deep equality for JSON-ish payload values (gates wall merges). */
function dataEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => dataEqual(item, b[index]));
  }
  if (typeof a === "object") {
    const recordA = a as Record<string, unknown>;
    const recordB = b as Record<string, unknown>;
    const keysA = Object.keys(recordA);
    const keysB = Object.keys(recordB);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) => key in recordB && dataEqual(recordA[key], recordB[key]));
  }
  return false;
}

export interface WallProps<TData = Record<string, unknown>> {
  thickness: number;
  height?: number;
  /** Consumer payload (semantics, materials...); see module doc. */
  data?: TData;
}

export interface Wall<TData = Record<string, unknown>> {
  id: string;
  a: Vec2;
  b: Vec2;
  thickness: number;
  height?: number;
  data?: TData;
}

export interface Room<TRoomData = Record<string, unknown>> {
  id: string;
  /** Ordered boundary vertices (implicitly closed). */
  polygon: Vec2[];
  area: number;
  centroid: Vec2;
  /** Ids of the walls bounding the room, in polygon order. */
  wallIds: string[];
  /** Consumer payload (floor material, name...); see module doc. */
  data?: TRoomData;
}

export interface FloorplanOptions {
  /** Welding tolerance in plan units. Default 1e-3. */
  epsilon?: number;
  /** Thickness applied to walls created without an explicit one. Default 100. */
  defaultThickness?: number;
  /** Height applied to walls created without an explicit one. */
  defaultHeight?: number;
  /** Id generator for walls and rooms. Defaults to `crypto.randomUUID`. */
  generateId?: () => string;
}

export interface WallJSON<TData = Record<string, unknown>> {
  id: string;
  a: Vec2;
  b: Vec2;
  thickness: number;
  height?: number;
  data?: TData;
}

export interface RoomJSON<TRoomData = Record<string, unknown>> {
  id: string;
  wallIds: string[];
  data?: TRoomData;
}

export interface FloorplanJSON<
  TWallData = Record<string, unknown>,
  TRoomData = Record<string, unknown>,
> {
  version: 1;
  walls: WallJSON<TWallData>[];
  rooms: RoomJSON<TRoomData>[];
}

type RoomRef<TRoomData> = Pick<Room<TRoomData>, "id" | "wallIds" | "data">;

export interface AddWallOptions<TData = Record<string, unknown>> {
  thickness?: number;
  height?: number;
  id?: string;
  data?: TData;
}

/** One wall of a batch stamp (see `Floorplan.addWalls`). */
export type StampWall<TData = Record<string, unknown>> = {
  a: Vec2;
  b: Vec2;
} & AddWallOptions<TData>;

function defaultGenerateId(): string {
  return crypto.randomUUID();
}

export class Floorplan<TWallData = Record<string, unknown>, TRoomData = Record<string, unknown>> {
  readonly epsilon: number;
  private readonly defaultThickness: number;
  private readonly defaultHeight: number | undefined;
  private readonly generateId: () => string;
  private readonly sketch: Sketch<WallProps<TWallData>>;
  private rooms: Room<TRoomData>[] = [];

  constructor(options: FloorplanOptions = {}) {
    this.epsilon = options.epsilon ?? 1e-3;
    this.defaultThickness = options.defaultThickness ?? 100;
    this.defaultHeight = options.defaultHeight;
    this.generateId = options.generateId ?? defaultGenerateId;
    this.sketch = new Sketch<WallProps<TWallData>>({
      epsilon: this.epsilon,
      generateId: this.generateId,
      // Only merge walls with equal properties, mirroring HomeByMe
      // Wall.computeAlignMerge which requires equal height and thickness.
      // Payloads must be equal too: a door wall never merges into a plain
      // wall, otherwise the semantics would be lost.
      canMerge: (p1, p2) =>
        (p1?.thickness ?? this.defaultThickness) === (p2?.thickness ?? this.defaultThickness) &&
        (p1?.height ?? this.defaultHeight) === (p2?.height ?? this.defaultHeight) &&
        dataEqual(p1?.data, p2?.data),
    });
  }

  getWalls(): Wall<TWallData>[] {
    return this.sketch.edges.map((edge) => this.toWall(edge));
  }

  getWall(id: string): Wall<TWallData> | undefined {
    const edge = this.sketch.getEdge(id);
    return edge ? this.toWall(edge) : undefined;
  }

  getRooms(): Room<TRoomData>[] {
    return this.rooms.map((room) => ({
      ...room,
      polygon: room.polygon.map(cloneVec),
      centroid: cloneVec(room.centroid),
      wallIds: [...room.wallIds],
      data: room.data === undefined ? undefined : cloneData(room.data),
    }));
  }

  /** The welded vertex nearest to `point` within epsilon, or null. */
  vertexAt(point: Vec2): Vec2 | null {
    return this.sketch.findVertex(point);
  }

  /** The nearest wall within `tolerance` of `point`, or null. */
  wallAt(point: Vec2, tolerance: number): Wall<TWallData> | null {
    let best: Wall<TWallData> | null = null;
    let bestDist = tolerance;
    for (const edge of this.sketch.edges) {
      const d = segmentDistanceToPoint(edge, point);
      if (d <= bestDist) {
        best = this.toWall(edge);
        bestDist = d;
      }
    }
    return best;
  }

  /**
   * Draw a wall between two points. Connected endpoints weld within
   * epsilon; crossings and T-junctions split the involved walls; collinear
   * continuations merge. Returns the created wall (the longest resulting
   * segment if the draw split it), or null when degenerate or duplicating
   * an existing wall.
   */
  addWall(a: Vec2, b: Vec2, options: AddWallOptions<TWallData> = {}): Wall<TWallData> | null {
    const edge = this.sketch.addEdge(a, b, options.id, {
      thickness: options.thickness ?? this.defaultThickness,
      height: options.height ?? this.defaultHeight,
      data: options.data,
    });
    if (!edge) return null;
    this.commit();
    return this.getWall(edge.id) ?? null;
  }

  /**
   * Stamp several walls at once (e.g. a room template dropped on the
   * plan). All edges are added before a single commit, so the stamped
   * walls weld into the existing topology and crossings between them are
   * resolved together. Returns the walls carrying the stamped ids after
   * resolution; fragments created by splits get fresh ids and are not
   * included.
   */
  addWalls(walls: StampWall<TWallData>[]): Wall<TWallData>[] {
    const ids: string[] = [];
    for (const wall of walls) {
      const edge = this.sketch.addEdge(wall.a, wall.b, wall.id, {
        thickness: wall.thickness ?? this.defaultThickness,
        height: wall.height ?? this.defaultHeight,
        data: wall.data,
      });
      if (edge) ids.push(edge.id);
    }
    this.commit();
    return ids
      .map((id) => this.getWall(id))
      .filter((wall): wall is Wall<TWallData> => wall !== undefined);
  }

  /** Delete a wall. Rooms are recomputed; collinear neighbors heal-merge. */
  deleteWall(id: string): boolean {
    const removed = this.sketch.removeEdge(id);
    if (removed) this.commit();
    return removed;
  }

  /**
   * Split a wall at a point of its interior. Both halves keep the wall
   * properties and payload; the longer half keeps the wall id (HomeByMe
   * `_mergeEdgeID` spirit). The split vertex is marked so later resolves
   * don't merge the halves back. Returns null when the point is not on the
   * wall interior.
   */
  splitWall(id: string, point: Vec2): [Wall<TWallData>, Wall<TWallData>] | null {
    const edge = this.sketch.getEdge(id);
    if (!edge) return null;
    if (!segmentIsPointOn(edge, point, this.epsilon)) return null;
    if (segmentIsPointExtremity(edge, point, this.epsilon)) return null;

    const thickness = edge.data?.thickness ?? this.defaultThickness;
    const height = edge.data?.height ?? this.defaultHeight;
    const payload = edge.data?.data;
    const lenA = dist(edge.a, point);
    const lenB = dist(edge.b, point);
    const idA = lenA >= lenB ? id : this.generateId();
    const idB = lenA >= lenB ? this.generateId() : id;

    this.sketch.removeEdge(id);
    this.sketch.addEdge(edge.a, point, idA, {
      thickness,
      height,
      data: payload === undefined ? undefined : cloneData(payload),
    });
    this.sketch.addEdge(point, edge.b, idB, {
      thickness,
      height,
      data: payload === undefined ? undefined : cloneData(payload),
    });
    // Mark before committing: resolve must not merge the halves back.
    this.sketch.markSplitVertex(point);
    this.commit();

    const wallA = this.getWall(idA);
    const wallB = this.getWall(idB);
    if (!wallA || !wallB) return null;
    return [wallA, wallB];
  }

  /**
   * Drag a vertex to a new position: every wall endpoint welded to the
   * vertex follows, so connected walls stretch or rotate. This is the
   * "stretch a wall" interaction. Returns false when no vertex was near
   * `from`.
   */
  dragVertex(from: Vec2, to: Vec2): boolean {
    const moved = this.sketch.moveVertex(from, to);
    if (moved === 0) return false;
    this.commit();
    return true;
  }

  /**
   * Translate a whole wall by `delta`. Endpoints shared with other walls
   * drag those walls along (they stretch), mirroring a wall drag in the
   * HomeByMe sketcher.
   */
  translateWall(id: string, delta: Vec2): boolean {
    const edge = this.sketch.getEdge(id);
    if (!edge) return false;
    const a = cloneVec(edge.a);
    const b = cloneVec(edge.b);
    this.sketch.moveVertex(a, addVec(a, delta));
    this.sketch.moveVertex(b, addVec(b, delta));
    this.commit();
    return true;
  }

  /**
   * Move a room as a unit by `delta`. Every boundary vertex of the room
   * moves exactly once, so the room translates rigidly; walls of adjacent
   * rooms welded to those vertices stretch (the neighbouring rooms
   * resize). Returns false when the room id is unknown or nothing moved.
   */
  translateRoom(roomId: string, delta: Vec2): boolean {
    const room = this.rooms.find((r) => r.id === roomId);
    if (!room) return false;
    const vertices: Vec2[] = [];
    for (const wallId of room.wallIds) {
      const edge = this.sketch.getEdge(wallId);
      if (!edge) continue;
      for (const pt of [edge.a, edge.b]) {
        if (!vertices.some((v) => eqVec(v, pt, this.epsilon))) {
          vertices.push(cloneVec(pt));
        }
      }
    }
    let moved = 0;
    for (const vertex of vertices) {
      moved += this.sketch.moveVertex(vertex, addVec(vertex, delta));
    }
    if (moved === 0) return false;
    this.commit();
    return true;
  }

  /** Update a wall's thickness and/or height. Geometry and payload are unchanged. */
  setWallProps(id: string, props: { thickness?: number; height?: number }): boolean {
    const edge = this.sketch.getEdge(id);
    if (!edge) return false;
    edge.data = {
      thickness: props.thickness ?? edge.data?.thickness ?? this.defaultThickness,
      height: props.height ?? edge.data?.height ?? this.defaultHeight,
      data: edge.data?.data,
    };
    return true;
  }

  /** Replace a wall's data payload. Geometry is unchanged. */
  setWallData(id: string, data: TWallData | undefined): boolean {
    const edge = this.sketch.getEdge(id);
    if (!edge) return false;
    edge.data = {
      thickness: edge.data?.thickness ?? this.defaultThickness,
      height: edge.data?.height ?? this.defaultHeight,
      data: data === undefined ? undefined : cloneData(data),
    };
    return true;
  }

  /**
   * Replace a room's data payload (e.g. floor material). Geometry is
   * unchanged; the payload is carried over by later recomputes via the
   * room identity matching.
   */
  setRoomData(roomId: string, data: TRoomData | undefined): boolean {
    const room = this.rooms.find((r) => r.id === roomId);
    if (!room) return false;
    room.data = data === undefined ? undefined : cloneData(data);
    return true;
  }

  /** Serialize walls and room identities for persistence or undo/redo. */
  toJSON(): FloorplanJSON<TWallData, TRoomData> {
    return {
      version: 1,
      walls: this.getWalls().map((w) => ({
        id: w.id,
        a: cloneVec(w.a),
        b: cloneVec(w.b),
        thickness: w.thickness,
        ...(w.height !== undefined ? { height: w.height } : {}),
        ...(w.data !== undefined ? { data: cloneData(w.data) } : {}),
      })),
      rooms: this.rooms.map((r) => ({
        id: r.id,
        wallIds: [...r.wallIds],
        ...(r.data !== undefined ? { data: cloneData(r.data) } : {}),
      })),
    };
  }

  /** Rebuild a floorplan from `toJSON` output. */
  static fromJSON<TWallData = Record<string, unknown>, TRoomData = Record<string, unknown>>(
    json: FloorplanJSON<TWallData, TRoomData>,
    options: FloorplanOptions = {},
  ): Floorplan<TWallData, TRoomData> {
    const floorplan = new Floorplan<TWallData, TRoomData>(options);
    floorplan.restore(json);
    return floorplan;
  }

  /** Snapshot for undo/redo: alias of `toJSON`. */
  snapshot(): FloorplanJSON<TWallData, TRoomData> {
    return this.toJSON();
  }

  /**
   * Replace the whole state with a snapshot. Room ids and payloads are
   * re-matched by shared boundary walls so identities survive the
   * round-trip.
   */
  restore(json: FloorplanJSON<TWallData, TRoomData>): void {
    this.sketch.edges = [];
    const previousRooms: RoomRef<TRoomData>[] = (json.rooms ?? []).map((r) => ({
      id: r.id,
      wallIds: [...r.wallIds],
      data: r.data === undefined ? undefined : cloneData(r.data),
    }));
    for (const wall of json.walls) {
      this.sketch.addEdge(wall.a, wall.b, wall.id, {
        thickness: wall.thickness,
        height: wall.height,
        data: wall.data === undefined ? undefined : cloneData(wall.data),
      });
    }
    this.recomputeRooms(previousRooms);
  }

  private toWall(edge: SketchEdge<WallProps<TWallData>>): Wall<TWallData> {
    return {
      id: edge.id,
      a: cloneVec(edge.a),
      b: cloneVec(edge.b),
      thickness: edge.data?.thickness ?? this.defaultThickness,
      ...(edge.data?.height !== undefined || this.defaultHeight !== undefined
        ? { height: edge.data?.height ?? this.defaultHeight }
        : {}),
      ...(edge.data?.data !== undefined ? { data: cloneData(edge.data.data) } : {}),
    };
  }

  /** Resolve the topology and recompute rooms, keeping identities. */
  private commit(): void {
    this.recomputeRooms(this.rooms);
  }

  private recomputeRooms(previousRooms: RoomRef<TRoomData>[]): void {
    const faces = this.sketch.findFaces();

    // Match new faces to previous rooms by shared boundary wall length,
    // greedy by descending score.
    const candidates: { faceIndex: number; roomIndex: number; score: number }[] = [];
    faces.forEach((face, faceIndex) => {
      previousRooms.forEach((room, roomIndex) => {
        const roomWalls = new Set(room.wallIds);
        let score = 0;
        for (const edgeId of face.edgeIds) {
          if (!roomWalls.has(edgeId)) continue;
          const edge = this.sketch.getEdge(edgeId);
          if (edge) score += segmentLength(edge);
        }
        if (score > this.epsilon) {
          candidates.push({ faceIndex, roomIndex, score });
        }
      });
    });
    candidates.sort((c1, c2) => c2.score - c1.score);

    const faceToRoom = new Map<number, number>();
    const usedRooms = new Set<number>();
    for (const candidate of candidates) {
      if (faceToRoom.has(candidate.faceIndex) || usedRooms.has(candidate.roomIndex)) continue;
      faceToRoom.set(candidate.faceIndex, candidate.roomIndex);
      usedRooms.add(candidate.roomIndex);
    }

    this.rooms = faces.map((face, faceIndex) => {
      const roomIndex = faceToRoom.get(faceIndex);
      const previous = roomIndex !== undefined ? previousRooms[roomIndex] : undefined;
      return {
        id: previous ? previous.id : this.generateId(),
        polygon: face.polygon,
        area: Math.abs(face.area),
        centroid: polygonCentroid(face.polygon),
        wallIds: face.edgeIds,
        data: previous?.data === undefined ? undefined : cloneData(previous.data),
      };
    });
  }
}
