import type { BackgroundElement } from "./stage-plan.models";
import { ARMCHAIR_SIZE_MM } from "./stage-state.lib";

/**
 * Pure geometry helpers for the floorplan editor (#308). Background elements
 * are edited as polylines: a rect wall's editable nodes are its 4 corners, and
 * the first node drag converts it to a `path` (see rectToPathElement).
 */

export interface PtMm {
  xMm: number;
  yMm: number;
}

/** style role marking a non-structural room separator edge */
export const SEPARATOR_ROLE = "roomSeparator";

type RectG = { kind: "rect"; xMm: number; yMm: number; widthMm: number; heightMm: number };

/** the 4 corners of a rect, top-left first, clockwise */
export function rectCorners(g: RectG): PtMm[] {
  return [
    { xMm: g.xMm, yMm: g.yMm },
    { xMm: g.xMm + g.widthMm, yMm: g.yMm },
    { xMm: g.xMm + g.widthMm, yMm: g.yMm + g.heightMm },
    { xMm: g.xMm, yMm: g.yMm + g.heightMm },
  ];
}

/** editable nodes of an element: path points or rect corners; null for images */
export function elementPoints(el: BackgroundElement): PtMm[] | null {
  const g = el.geometry;
  if (g.kind === "path") return g.points.map((p) => ({ xMm: p.xMm, yMm: p.yMm }));
  if (g.kind === "rect") return rectCorners(g);
  return null;
}

/** rect -> 4-corner path, keeping id/semantics/style (#308) */
export function rectToPathElement(el: BackgroundElement): BackgroundElement {
  const g = el.geometry;
  if (g.kind !== "rect") return el;
  return { ...el, geometry: { kind: "path", points: rectCorners(g) } };
}

/** translate the whole element by (dxMm, dyMm) — "drag the wall to resize rooms" */
export function translateElement(
  el: BackgroundElement,
  dxMm: number,
  dyMm: number,
): BackgroundElement {
  const g = el.geometry;
  if (g.kind === "rect" || g.kind === "image") {
    return { ...el, geometry: { ...g, xMm: g.xMm + dxMm, yMm: g.yMm + dyMm } };
  }
  return {
    ...el,
    geometry: {
      kind: "path",
      points: g.points.map((p) => ({ xMm: p.xMm + dxMm, yMm: p.yMm + dyMm })),
    },
  };
}

/**
 * Move one node (index into elementPoints) to `to`. Rects are converted to
 * paths first so a corner drag distorts the shape instead of resizing the box.
 */
export function moveElementPoint(
  el: BackgroundElement,
  index: number,
  to: PtMm,
): BackgroundElement {
  const g = el.geometry;
  if (g.kind === "path") {
    return {
      ...el,
      geometry: {
        kind: "path",
        points: g.points.map((p, i) => (i === index ? { xMm: to.xMm, yMm: to.yMm } : p)),
      },
    };
  }
  return moveElementPoint(rectToPathElement(el), index, to);
}

export function segmentLengthMm(a: PtMm, b: PtMm): number {
  return Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
}

/** distance from point p to segment ab */
export function distToSegmentMm(p: PtMm, a: PtMm, b: PtMm): number {
  const abx = b.xMm - a.xMm;
  const aby = b.yMm - a.yMm;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return Math.hypot(p.xMm - a.xMm, p.yMm - a.yMm);
  let t = ((p.xMm - a.xMm) * abx + (p.yMm - a.yMm) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.xMm - (a.xMm + t * abx), p.yMm - (a.yMm + t * aby));
}

/**
 * Split the element's longest edge at its midpoint, inserting a new node
 * (#308 "Split"). Rects are treated as closed loops (converted to paths);
 * paths are open polylines.
 */
export function splitElement(el: BackgroundElement): BackgroundElement {
  const closed = el.geometry.kind === "rect";
  const base = closed ? rectToPathElement(el) : el;
  const points = elementPoints(base);
  if (!points || points.length < 2) return el;
  const segs: { i: number; len: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    segs.push({ i, len: segmentLengthMm(points[i], points[i + 1]) });
  }
  if (closed) {
    segs.push({ i: points.length - 1, len: segmentLengthMm(points[points.length - 1], points[0]) });
  }
  let best = segs[0];
  for (const s of segs) if (s.len > best.len) best = s;
  const a = points[best.i];
  const b = points[(best.i + 1) % points.length];
  const mid: PtMm = { xMm: Math.round((a.xMm + b.xMm) / 2), yMm: Math.round((a.yMm + b.yMm) / 2) };
  const newPoints = [...points];
  newPoints.splice(best.i + 1, 0, mid);
  return { ...base, geometry: { kind: "path", points: newPoints } };
}

/** hit test in mm space; rects/images by bounds, paths by segment distance */
export function hitElement(el: BackgroundElement, p: PtMm, tolMm: number): boolean {
  const g = el.geometry;
  if (g.kind === "rect" || g.kind === "image") {
    return (
      p.xMm >= g.xMm - tolMm &&
      p.xMm <= g.xMm + g.widthMm + tolMm &&
      p.yMm >= g.yMm - tolMm &&
      p.yMm <= g.yMm + g.heightMm + tolMm
    );
  }
  for (let i = 0; i < g.points.length - 1; i++) {
    if (distToSegmentMm(p, g.points[i], g.points[i + 1]) <= tolMm) return true;
  }
  return false;
}

/** index of the node handle at p (within tolMm), or null */
export function hitPointIndex(el: BackgroundElement, p: PtMm, tolMm: number): number | null {
  const pts = elementPoints(el);
  if (!pts) return null;
  let best = -1;
  let bestD = tolMm;
  pts.forEach((pt, i) => {
    const d = Math.hypot(pt.xMm - p.xMm, pt.yMm - p.yMm);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best >= 0 ? best : null;
}

/** wall-like edges can be split: structural walls and room separators */
export function isWallLike(el: BackgroundElement): boolean {
  return el.semantics.type === "wall" || el.style?.role === SEPARATOR_ROLE;
}

/** create an edge element from clicked nodes */
export function makeEdgeElement(
  id: string,
  points: PtMm[],
  kind: "wall" | "separator",
): BackgroundElement {
  return {
    id,
    semantics: kind === "wall" ? { type: "wall" } : { type: "generic" },
    ...(kind === "separator" ? { style: { role: SEPARATOR_ROLE } } : {}),
    geometry: { kind: "path", points: points.map((p) => ({ ...p })) },
  };
}

/** create a seat (armchair) centered at `center` */
export function makeSeatElement(id: string, center: PtMm): BackgroundElement {
  return {
    id,
    semantics: { type: "seat" },
    geometry: {
      kind: "rect",
      xMm: Math.round(center.xMm - ARMCHAIR_SIZE_MM.width / 2),
      yMm: Math.round(center.yMm - ARMCHAIR_SIZE_MM.height / 2),
      widthMm: ARMCHAIR_SIZE_MM.width,
      heightMm: ARMCHAIR_SIZE_MM.height,
    },
    style: { role: "armchair" },
  };
}
