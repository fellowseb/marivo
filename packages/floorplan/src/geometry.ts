/**
 * 2D geometry primitives as immutable functions over plain
 * `{ x, y }` objects. All epsilons are expressed in plan units.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export const DEFAULT_EPSILON = 1e-9;
/** Angular tolerance in radians */
export const DEFAULT_ANGLE_EPSILON = 1e-3;

export function vec(x: number, y: number): Vec2 {
  return { x, y };
}

export function cloneVec(v: Vec2): Vec2 {
  return { x: v.x, y: v.y };
}

export function addVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function subVec(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scaleVec(v: Vec2, s: number): Vec2 {
  return { x: v.x * s, y: v.y * s };
}

export function negateVec(v: Vec2): Vec2 {
  return { x: -v.x, y: -v.y };
}

export function dotVec(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function crossVec(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function lengthSqVec(v: Vec2): number {
  return v.x * v.x + v.y * v.y;
}

export function lengthVec(v: Vec2): number {
  return Math.sqrt(lengthSqVec(v));
}

export function distSq(a: Vec2, b: Vec2): number {
  return lengthSqVec(subVec(a, b));
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.sqrt(distSq(a, b));
}

export function normalizeVec(v: Vec2): Vec2 {
  const len = lengthVec(v);
  if (len < DEFAULT_EPSILON) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

/** Right-hand perpendicular */
export function perpVec(v: Vec2): Vec2 {
  return { x: v.y, y: -v.x };
}

export function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Epsilon equality */
export function eqVec(a: Vec2, b: Vec2, epsilon: number = DEFAULT_EPSILON): boolean {
  return Math.abs(a.x - b.x) <= epsilon && Math.abs(a.y - b.y) <= epsilon;
}

/** Signed angle from `u` to `v` in radians, in ]-PI, PI]. */
export function signedAngle(u: Vec2, v: Vec2): number {
  return Math.atan2(crossVec(u, v), dotVec(u, v));
}

/** True when both directions are collinear (parallel or anti-parallel). */
export function dirsCollinear(
  u: Vec2,
  v: Vec2,
  angleEpsilon: number = DEFAULT_ANGLE_EPSILON,
): boolean {
  const nu = normalizeVec(u);
  const nv = normalizeVec(v);
  if (lengthSqVec(nu) < DEFAULT_EPSILON || lengthSqVec(nv) < DEFAULT_EPSILON) return false;
  return Math.abs(crossVec(nu, nv)) <= Math.sin(angleEpsilon);
}

export interface Segment {
  a: Vec2;
  b: Vec2;
}

export function segment(a: Vec2, b: Vec2): Segment {
  return { a: cloneVec(a), b: cloneVec(b) };
}

export function segmentLength(s: Segment): number {
  return dist(s.a, s.b);
}

/** Normalized direction from `a` to `b` */
export function segmentDir(s: Segment): Vec2 {
  return normalizeVec(subVec(s.b, s.a));
}

export function segmentPointAt(s: Segment, t: number): Vec2 {
  return lerpVec(s.a, s.b, t);
}

/**
 * Curvilinear abscissa of `p` projected on the segment line: signed distance
 * from `s.a` along the segment direction
 */
export function segmentProjectT(s: Segment, p: Vec2): number {
  const dir = segmentDir(s);
  return dotVec(subVec(p, s.a), dir);
}

/** Signed distance from `p` to the segment line. Mirrors `Line2.signedDistanceToPoint`. */
export function segmentLineSignedDistance(s: Segment, p: Vec2): number {
  const dir = segmentDir(s);
  return dir.x * (s.a.y - p.y) - dir.y * (s.a.x - p.x);
}

export function segmentLineDistance(s: Segment, p: Vec2): number {
  return Math.abs(segmentLineSignedDistance(s, p));
}

/** Closest point on the segment (clamped) to `p`. */
export function segmentClosestPoint(s: Segment, p: Vec2): Vec2 {
  const len = segmentLength(s);
  if (len < DEFAULT_EPSILON) return cloneVec(s.a);
  const t = segmentProjectT(s, p) / len;
  return segmentPointAt(s, Math.min(1, Math.max(0, t)));
}

/** Distance from `p` to the segment (clamped). Mirrors `Segment2.distanceToPoint`. */
export function segmentDistanceToPoint(s: Segment, p: Vec2): number {
  return dist(segmentClosestPoint(s, p), p);
}

/** True when `p` lies on the segment within `epsilon`. Mirrors `Segment2.isPointOn`. */
export function segmentIsPointOn(s: Segment, p: Vec2, epsilon: number = DEFAULT_EPSILON): boolean {
  return segmentDistanceToPoint(s, p) <= epsilon;
}

/** True when `p` is one of the segment extremities within `epsilon`. */
export function segmentIsPointExtremity(
  s: Segment,
  p: Vec2,
  epsilon: number = DEFAULT_EPSILON,
): boolean {
  return eqVec(s.a, p, epsilon) || eqVec(s.b, p, epsilon);
}

/**
 * Intersection point of two segments, endpoints included, or null when they
 * don't intersect. Parallel (including collinear) segments return null:
 * collinear overlap is handled by the topology merge pass.
 */
export function segmentIntersection(
  s1: Segment,
  s2: Segment,
  epsilon: number = DEFAULT_EPSILON,
): Vec2 | null {
  const d1 = subVec(s1.b, s1.a);
  const d2 = subVec(s2.b, s2.a);
  const denom = crossVec(d1, d2);
  const len1 = lengthVec(d1);
  const len2 = lengthVec(d2);
  if (len1 < epsilon || len2 < epsilon) return null;
  // Parallel lines: no unique intersection point.
  if (Math.abs(denom) <= epsilon * len1 * len2) return null;

  const t = crossVec(subVec(s2.a, s1.a), d2) / denom;
  const u = crossVec(subVec(s2.a, s1.a), d1) / denom;
  const tol = epsilon / Math.min(len1, len2);
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return segmentPointAt(s1, Math.min(1, Math.max(0, t)));
}

/**
 * Length of the collinear overlap between two segments. Returns 0 when not collinear.
 */
export function segmentConfusedLength(
  s1: Segment,
  s2: Segment,
  epsilon: number = DEFAULT_EPSILON,
): number {
  const d1 = segmentDir(s1);
  const d2 = segmentDir(s2);
  if (!dirsCollinear(d1, d2)) return 0;
  if (segmentLineDistance(s1, s2.a) > epsilon || segmentLineDistance(s1, s2.b) > epsilon) return 0;

  const len1 = segmentLength(s1);
  if (len1 < epsilon) return 0;
  let t0 = segmentProjectT(s1, s2.a);
  let t1 = segmentProjectT(s1, s2.b);
  if (t0 > t1) [t0, t1] = [t1, t0];
  const start = Math.max(0, t0);
  const end = Math.min(len1, t1);
  return Math.max(0, end - start);
}

/** Signed polygon area (shoelace). Positive = counter-clockwise (y-up). */
export function polygonSignedArea(polygon: Vec2[]): number {
  let area = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    area += p.x * q.y - q.x * p.y;
  }
  return area / 2;
}

export function polygonArea(polygon: Vec2[]): number {
  return Math.abs(polygonSignedArea(polygon));
}

export function polygonCentroid(polygon: Vec2[]): Vec2 {
  const area = polygonSignedArea(polygon);
  if (Math.abs(area) < DEFAULT_EPSILON) {
    // Degenerate polygon: fall back to the average of vertices.
    const sum = polygon.reduce((acc, p) => addVec(acc, p), vec(0, 0));
    return scaleVec(sum, 1 / Math.max(1, polygon.length));
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i];
    const q = polygon[(i + 1) % polygon.length];
    const cross = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  return { x: cx / (6 * area), y: cy / (6 * area) };
}

/** Ray-casting point-in-polygon test. Points on the boundary count as inside. */
export function pointInPolygon(
  p: Vec2,
  polygon: Vec2[],
  epsilon: number = DEFAULT_EPSILON,
): boolean {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (segmentDistanceToPoint({ a, b }, p) <= epsilon) return true;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (pi.y > p.y !== pj.y > p.y && p.x < ((pj.x - pi.x) * (p.y - pi.y)) / (pj.y - pi.y) + pi.x) {
      inside = !inside;
    }
  }
  return inside;
}
