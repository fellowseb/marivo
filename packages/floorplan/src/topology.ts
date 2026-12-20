/**
 * Planar topology for 2D floorplan sketching with a half-edge
 * face traversal on top to detect rooms.
 *
 * Edges carry an optional user data payload (e.g. wall thickness) which
 * travels with the geometry through splits and merges.
 *
 * Known limitations:
 * - Nested disconnected loops (e.g. a courtyard drawn as a separate closed
 *   loop inside a room) yield overlapping faces, one per loop, instead of
 *   a face with a hole.
 * - Collinear edges meeting at a degree-2 vertex are merged by `resolve`,
 *   except at vertices explicitly marked with `markSplitVertex` (user
 *   splits are preserved until the vertex is moved or a new edge is drawn
 *   from it).
 */

import {
  type Vec2,
  cloneVec,
  subVec,
  dotVec,
  dist,
  eqVec,
  dirsCollinear,
  segmentProjectT,
  segmentIsPointOn,
  segmentIsPointExtremity,
  segmentIntersection,
  segmentConfusedLength,
  segmentLineDistance,
  polygonSignedArea,
  DEFAULT_EPSILON,
} from "./geometry.ts";

export interface SketchEdge<T = undefined> {
  id: string;
  a: Vec2;
  b: Vec2;
  data?: T;
}

export interface Face {
  /** Ordered boundary vertices (implicitly closed). */
  polygon: Vec2[];
  /** Boundary edge ids; `edgeIds[i]` connects `polygon[i]` to `polygon[i + 1]`. */
  edgeIds: string[];
  /** Signed area: positive for bounded faces, negative for the outer face. */
  area: number;
}

export interface SketchOptions<T = undefined> {
  /** Welding / intersection tolerance, in plan units. */
  epsilon?: number;
  /** Id generator for new edges. Defaults to `crypto.randomUUID`. */
  generateId?: () => string;
  /**
   * Whether two edges may be merged by `resolve`. Defaults to always true.
   * The floorplan layer uses it to only merge walls with equal properties.
   */
  canMerge?: (dataA: T | undefined, dataB: T | undefined) => boolean;
}

interface HalfEdge {
  from: string;
  to: string;
  fromPt: Vec2;
  edgeId: string;
  angle: number;
}

function vertexKey(v: Vec2): string {
  return `${v.x},${v.y}`;
}

function defaultGenerateId(): string {
  return crypto.randomUUID();
}

export class Sketch<T = undefined> {
  readonly epsilon: number;
  edges: SketchEdge<T>[] = [];
  private readonly generateId: () => string;
  private readonly canMerge: (dataA: T | undefined, dataB: T | undefined) => boolean;
  /** Vertices where the user explicitly split an edge: never auto-merged. */
  private readonly splitVertices = new Set<string>();

  constructor(options: SketchOptions<T> = {}) {
    this.epsilon = options.epsilon ?? DEFAULT_EPSILON;
    this.generateId = options.generateId ?? defaultGenerateId;
    this.canMerge = options.canMerge ?? (() => true);
  }

  /**
   * Append a raw edge. The sketch is not normalized until `resolve()` is
   * called. Returns null when the edge is degenerate (shorter than epsilon).
   * Drawing an edge clears any split mark near its endpoints: explicitly
   * drawing from a split vertex expresses the intent to connect there.
   */
  addEdge(a: Vec2, b: Vec2, id?: string, data?: T): SketchEdge<T> | null {
    if (dist(a, b) <= this.epsilon) return null;
    this.clearSplitMarksNear(a);
    this.clearSplitMarksNear(b);
    const edge: SketchEdge<T> = {
      id: id ?? this.generateId(),
      a: cloneVec(a),
      b: cloneVec(b),
      data,
    };
    this.edges.push(edge);
    return edge;
  }

  removeEdge(id: string): boolean {
    const index = this.edges.findIndex((e) => e.id === id);
    if (index === -1) return false;
    this.edges.splice(index, 1);
    return true;
  }

  getEdge(id: string): SketchEdge<T> | undefined {
    return this.edges.find((e) => e.id === id);
  }

  /** All distinct edge endpoints, welded within epsilon. */
  vertices(): Vec2[] {
    const clusters: Vec2[] = [];
    for (const edge of this.edges) {
      for (const pt of [edge.a, edge.b]) {
        if (!clusters.some((c) => eqVec(c, pt, this.epsilon))) {
          clusters.push(cloneVec(pt));
        }
      }
    }
    return clusters;
  }

  /** The welded vertex nearest to `point` within epsilon, or null. */
  findVertex(point: Vec2): Vec2 | null {
    let best: Vec2 | null = null;
    let bestDist = this.epsilon;
    for (const v of this.vertices()) {
      const d = dist(v, point);
      if (d <= bestDist) {
        best = v;
        bestDist = d;
      }
    }
    return best;
  }

  /**
   * Move every edge endpoint welded to `from` (within epsilon) to `to`.
   * This is the primitive behind "stretch a wall": connected walls follow
   * the shared vertex. Call `resolve()` afterwards to re-normalize.
   * Split marks at the moved vertex are cleared. Returns the number of
   * endpoints moved.
   */
  moveVertex(from: Vec2, to: Vec2): number {
    let moved = 0;
    for (const edge of this.edges) {
      for (const key of ["a", "b"] as const) {
        if (eqVec(edge[key], from, this.epsilon)) {
          this.splitVertices.delete(vertexKey(edge[key]));
          edge[key] = cloneVec(to);
          moved++;
        }
      }
    }
    this.splitVertices.delete(vertexKey(to));
    return moved;
  }

  /**
   * Mark the vertex nearest to `point` (within epsilon) as an explicit
   * user split: `resolve` will never merge the two collinear edges meeting
   * there. Call after `resolve` so the vertex exists. The mark survives
   * until the vertex is moved or a new edge is drawn from it.
   */
  markSplitVertex(point: Vec2): boolean {
    for (const edge of this.edges) {
      for (const pt of [edge.a, edge.b]) {
        if (eqVec(pt, point, this.epsilon)) {
          this.splitVertices.add(vertexKey(pt));
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Normalize the sketch:
   * 1. drop degenerate edges,
   * 2. weld endpoints within epsilon (canonical point = first encountered),
   * 3. split edges at every intersection and T-junction,
   * 4. remove duplicate edges,
   * 5. merge collinear edge pairs meeting at a degree-2 vertex
   *    (junctions of 3+ edges are never merged away,
   *    and neither are explicitly marked split vertices),
   * 6. re-assign edge ids by maximum overlap with the pre-resolve edges.
   *
   * Idempotent: resolving an already resolved sketch changes nothing.
   */
  resolve(): void {
    const before = this.edges.map((e) => ({
      id: e.id,
      a: cloneVec(e.a),
      b: cloneVec(e.b),
      data: e.data,
    }));

    this.edges = this.edges.filter((e) => dist(e.a, e.b) > this.epsilon);
    this.weldVertices();
    this.splitAtIntersections();
    this.dedupeEdges();
    this.mergeCollinearEdges();
    this.dedupeEdges();
    this.inheritIds(before);
  }

  /**
   * Extract the bounded faces (rooms) of the sketch. Resolves the sketch
   * first. Bounded faces come out with positive signed area; the outer face
   * of each connected component (negative area) and degenerate zero-area
   * cycles (dangling edges) are discarded.
   */
  findFaces(): Face[] {
    this.resolve();
    if (this.edges.length === 0) return [];

    // Build half-edges, both directions per edge.
    const outgoing = new Map<string, HalfEdge[]>();
    const halfEdges: HalfEdge[] = [];
    for (const edge of this.edges) {
      const dir = subVec(edge.b, edge.a);
      const forward: HalfEdge = {
        from: vertexKey(edge.a),
        to: vertexKey(edge.b),
        fromPt: edge.a,
        edgeId: edge.id,
        angle: Math.atan2(dir.y, dir.x),
      };
      const backward: HalfEdge = {
        from: vertexKey(edge.b),
        to: vertexKey(edge.a),
        fromPt: edge.b,
        edgeId: edge.id,
        angle: Math.atan2(-dir.y, -dir.x),
      };
      halfEdges.push(forward, backward);
      for (const h of [forward, backward]) {
        const list = outgoing.get(h.from);
        if (list) list.push(h);
        else outgoing.set(h.from, [h]);
      }
    }
    for (const list of outgoing.values()) {
      list.sort((h1, h2) => h1.angle - h2.angle);
    }

    // next(h): at h.to, the outgoing half-edge immediately preceding
    // reverse(h) in counter-clockwise order. This keeps the traversed face
    // on the left of every half-edge.
    const next = new Map<HalfEdge, HalfEdge>();
    for (const h of halfEdges) {
      const list = outgoing.get(h.to);
      if (!list || list.length === 0) continue;
      const reverseIndex = list.findIndex((o) => o.to === h.from);
      if (reverseIndex === -1) continue;
      next.set(h, list[(reverseIndex - 1 + list.length) % list.length]);
    }

    // Traverse cycles.
    const visited = new Set<HalfEdge>();
    const cycles: Face[] = [];
    for (const start of halfEdges) {
      if (visited.has(start)) continue;
      const polygon: Vec2[] = [];
      const edgeIds: string[] = [];
      let current = start;
      while (!visited.has(current)) {
        visited.add(current);
        polygon.push(cloneVec(current.fromPt));
        edgeIds.push(current.edgeId);
        const following = next.get(current);
        if (!following) break;
        current = following;
      }
      if (current !== start) continue; // open chain, not a cycle
      if (polygon.length < 3) continue;
      cycles.push({ polygon, edgeIds, area: polygonSignedArea(polygon) });
    }

    // Keep bounded faces only: positive area above the epsilon threshold.
    const areaEpsilon = this.epsilon * this.epsilon;
    return cycles.filter((f) => f.area > areaEpsilon);
  }

  private clearSplitMarksNear(point: Vec2): void {
    for (const key of this.splitVertices) {
      const [x, y] = key.split(",").map(Number);
      if (eqVec({ x, y }, point, this.epsilon)) {
        this.splitVertices.delete(key);
      }
    }
  }

  /** Replace every endpoint by the canonical point of its epsilon-cluster. */
  private weldVertices(): void {
    const canonical: Vec2[] = [];
    const canonOf = (pt: Vec2): Vec2 => {
      const found = canonical.find((c) => eqVec(c, pt, this.epsilon));
      if (found) return found;
      const fresh = cloneVec(pt);
      canonical.push(fresh);
      return fresh;
    };
    for (const edge of this.edges) {
      edge.a = cloneVec(canonOf(edge.a));
      edge.b = cloneVec(canonOf(edge.b));
    }
  }

  /** Split edges at every pairwise intersection and at T-junctions. */
  private splitAtIntersections(): void {
    const splitPoints = new Map<string, Vec2[]>();
    const addSplit = (edge: SketchEdge<T>, pt: Vec2) => {
      if (segmentIsPointExtremity(edge, pt, this.epsilon)) return;
      const list = splitPoints.get(edge.id);
      if (list) list.push(cloneVec(pt));
      else splitPoints.set(edge.id, [cloneVec(pt)]);
    };

    for (let i = 0; i < this.edges.length; i++) {
      for (let j = i + 1; j < this.edges.length; j++) {
        const e1 = this.edges[i];
        const e2 = this.edges[j];
        const intersection = segmentIntersection(e1, e2, this.epsilon);
        if (intersection) {
          addSplit(e1, intersection);
          addSplit(e2, intersection);
        }
        // T-junctions and collinear overlaps (parallel segments don't
        // intersect per segmentIntersection).
        for (const q of [e2.a, e2.b]) {
          if (segmentIsPointOn(e1, q, this.epsilon)) addSplit(e1, q);
        }
        for (const q of [e1.a, e1.b]) {
          if (segmentIsPointOn(e2, q, this.epsilon)) addSplit(e2, q);
        }
      }
    }

    if (splitPoints.size === 0) return;

    const resolved: SketchEdge<T>[] = [];
    for (const edge of this.edges) {
      const points = splitPoints.get(edge.id);
      if (!points || points.length === 0) {
        resolved.push(edge);
        continue;
      }
      const sorted = points
        .map((p) => ({ p, t: segmentProjectT(edge, p) }))
        .sort((s1, s2) => s1.t - s2.t)
        .map((s) => s.p);
      const chain: Vec2[] = [edge.a];
      for (const p of sorted) {
        const last = chain[chain.length - 1];
        if (dist(last, p) > this.epsilon && dist(p, edge.b) > this.epsilon) {
          chain.push(p);
        }
      }
      chain.push(edge.b);
      for (let k = 0; k < chain.length - 1; k++) {
        if (dist(chain[k], chain[k + 1]) <= this.epsilon) continue;
        resolved.push({
          id: this.generateId(),
          a: cloneVec(chain[k]),
          b: cloneVec(chain[k + 1]),
          data: edge.data,
        });
      }
    }
    this.edges = resolved;
  }

  /** Remove duplicate edges (same endpoint pair, either orientation). */
  private dedupeEdges(): void {
    const seen = new Set<string>();
    this.edges = this.edges.filter((edge) => {
      const key1 = `${vertexKey(edge.a)}|${vertexKey(edge.b)}`;
      const key2 = `${vertexKey(edge.b)}|${vertexKey(edge.a)}`;
      if (seen.has(key1) || seen.has(key2)) return false;
      seen.add(key1);
      return true;
    });
  }

  /**
   * Merge pairs of collinear edges that meet at a degree-2 vertex, repeated
   * until fixpoint. Restricted to
   * degree-2 vertices so that junctions are preserved, and skipping
   * explicitly marked split vertices.
   */
  private mergeCollinearEdges(): void {
    for (;;) {
      const incident = new Map<string, { edge: SketchEdge<T>; end: "a" | "b" }[]>();
      for (const edge of this.edges) {
        for (const end of ["a", "b"] as const) {
          const key = vertexKey(edge[end]);
          const list = incident.get(key);
          if (list) list.push({ edge, end });
          else incident.set(key, [{ edge, end }]);
        }
      }

      let merged = false;
      for (const [key, list] of incident) {
        if (list.length !== 2) continue;
        if (this.splitVertices.has(key)) continue;
        const [first, second] = list;
        if (first.edge === second.edge) continue;
        if (!this.canMerge(first.edge.data, second.edge.data)) continue;

        // Directions pointing away from the shared vertex.
        const dir1 =
          first.end === "a"
            ? subVec(first.edge.b, first.edge.a)
            : subVec(first.edge.a, first.edge.b);
        const dir2 =
          second.end === "a"
            ? subVec(second.edge.b, second.edge.a)
            : subVec(second.edge.a, second.edge.b);

        // Collinear and extending in opposite directions = straight line
        // through the vertex. Same-direction collinear edges overlap and
        // must not be merged.
        if (!dirsCollinear(dir1, dir2) || dotVec(dir1, dir2) >= 0) continue;

        const far1 = first.end === "a" ? first.edge.b : first.edge.a;
        const far2 = second.end === "a" ? second.edge.b : second.edge.a;
        // Safety: both far ends must lie on the same line.
        if (segmentLineDistance(first.edge, far2) > this.epsilon) continue;
        if (segmentConfusedLength(first.edge, second.edge, this.epsilon) > this.epsilon) continue;

        const mergedEdge: SketchEdge<T> = {
          id: this.generateId(),
          a: cloneVec(far1),
          b: cloneVec(far2),
          data: first.edge.data,
        };
        this.edges = this.edges.filter((e) => e !== first.edge && e !== second.edge);
        this.edges.push(mergedEdge);
        merged = true;
        break;
      }
      if (!merged) return;
    }
  }

  /**
   * Re-assign ids of transformed edges by maximum collinear overlap with
   * the pre-resolve edges, greedy by descending overlap length.
   */
  private inheritIds(before: SketchEdge<T>[]): void {
    if (before.length === 0 || this.edges.length === 0) return;

    const candidates: { afterIndex: number; beforeIndex: number; overlap: number }[] = [];
    for (let ai = 0; ai < this.edges.length; ai++) {
      for (let bi = 0; bi < before.length; bi++) {
        const overlap = segmentConfusedLength(this.edges[ai], before[bi], this.epsilon);
        if (overlap > this.epsilon) {
          candidates.push({ afterIndex: ai, beforeIndex: bi, overlap });
        }
      }
    }
    candidates.sort((c1, c2) => c2.overlap - c1.overlap);

    const assignedAfter = new Set<number>();
    const usedBefore = new Set<number>();
    for (const candidate of candidates) {
      if (assignedAfter.has(candidate.afterIndex) || usedBefore.has(candidate.beforeIndex)) {
        continue;
      }
      this.edges[candidate.afterIndex].id = before[candidate.beforeIndex].id;
      assignedAfter.add(candidate.afterIndex);
      usedBefore.add(candidate.beforeIndex);
    }
  }
}
