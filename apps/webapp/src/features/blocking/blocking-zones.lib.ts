/**
 * Stage zones (#352, milestone 1 — pure math, no UI yet).
 *
 * Zones are a human vocabulary layer on top of the mm-precise stage model:
 * the millimeter pose stays the source of truth, a zone is a derived label
 * ("Romeo: DSL" / "Roméo : avant-scène cour") plus an input shortcut.
 *
 * Conventions (stage-plan.models.ts): origin = stage top-left, x right,
 * y down, integer millimeters. Element poses are CENTERS.
 *
 * Orientation: the audience edge comes from the `stageFront` wall role.
 * Downstage = toward the audience; the actor faces the audience, so the
 * actor's left is the HOUSE's right (côté cour). On a plan page with the
 * public at the bottom, DSL therefore renders bottom-RIGHT — never mix
 * perspectives silently (#352 annex).
 *
 * The grid covers the STAGE side of the stageFront line only (the default
 * plan includes an audience strip that must not be gridded).
 *
 * StageZone is inferred from the API zod schema (#352 milestone 2),
 * persisted in the stage-plan state.
 */

import {
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  polygonSignedArea,
  type Vec2,
} from "@marivo/floorplan";
import type { PlanDimensionsMm, PlanFloorplan, StageZone } from "./stage-plan.models";

export type { StageZone };

export type StageEdge = "top" | "right" | "bottom" | "left";
export type ZoneLabelLang = "en" | "fr" | "both";

/** Rectangle in plan mm (origin = stage top-left, y down) */
export type ZoneRect = StageZone["rect"];

/** The audience edge: which plan edge the public sits on + the stageFront line offset. */
export interface StageFront {
  edge: StageEdge;
  /** position of the stageFront line along the perpendicular axis, in mm */
  offsetMm: number;
  /**
   * Along-axis extent of the designated line (x-range for a horizontal
   * front, y-range for a vertical one), in mm. The grid spans this range so
   * it follows the line when the stage is moved sideways (#352). Absent for
   * the seats/default fallbacks, which span the whole plan.
   */
  spanMm?: { min: number; max: number };
  /**
   * Rectangle the grid must fill, in mm (#356): set for stage-area fronts so
   * the 9-grid covers the stage AREA (clipped to the stage side of the front
   * edge) instead of the plan-edge-to-line strip. Absent for the legacy
   * wall/seats/default sources.
   */
  fillRect?: ZoneRect;
  /**
   * Stage area outline in plan mm (#356): when present, each generated grid
   * cell is clipped to this polygon so no cell paints outside the stage
   * area and the whole area surface stays covered. Set by the editor dialog
   * from the derived area polygon (the persisted plan only stores wall ids).
   */
  clipPolygon?: Vec2[];
  /**
   * Front line geometry (#356): the front wall segment. When present
   * together with a clip polygon, the grid is generated in the front-edge
   * frame — rows parallel to the edge, columns ORTHOGONAL to it, definition
   * anchored on the line — instead of the plan axes.
   */
  line?: { a: Vec2; b: Vec2 };
}

/* ------------------------------------------------------------------------- */
/* Audience edge detection                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Locate the audience edge from the floorplan: the wall carrying the
 * `stageFront` role, then which side of that line the public is on.
 * Side detection uses the seat objects when present (semantically correct),
 * else the nearer-plan-edge heuristic (the stage is usually the larger area).
 * Returns null when no stageFront wall exists (template can be skipped).
 */
type PlanWall = PlanFloorplan["walls"][number];
type PlanObject = PlanFloorplan["objects"][number];

/**
 * Audience edge derived from one wall (#356): orientation from the wall
 * direction, audience side from the seats when present (else the nearer plan
 * edge), offset = wall center-line, span = the wall's along-axis extent.
 */
export function frontFromWall(
  wall: PlanWall,
  objects: PlanObject[],
  dims: PlanDimensionsMm,
): StageFront {
  const horizontal = Math.abs(wall.b.x - wall.a.x) >= Math.abs(wall.b.y - wall.a.y);
  const seats = objects.filter((o) => o.kind === "seat");
  const seatCenter = (o: (typeof seats)[number]) => ({
    x: o.xMm + o.widthMm / 2,
    y: o.yMm + o.heightMm / 2,
  });

  if (horizontal) {
    const offset = (wall.a.y + wall.b.y) / 2;
    let edge: StageEdge;
    if (seats.length > 0) {
      const avgY = seats.reduce((s, o) => s + seatCenter(o).y, 0) / seats.length;
      edge = avgY > offset ? "bottom" : "top";
    } else {
      edge = offset < dims.height / 2 ? "top" : "bottom";
    }
    return {
      edge,
      offsetMm: Math.round(offset),
      spanMm: { min: Math.min(wall.a.x, wall.b.x), max: Math.max(wall.a.x, wall.b.x) },
      line: { a: wall.a, b: wall.b },
    };
  }

  const offset = (wall.a.x + wall.b.x) / 2;
  let edge: StageEdge;
  if (seats.length > 0) {
    const avgX = seats.reduce((s, o) => s + seatCenter(o).x, 0) / seats.length;
    edge = avgX > offset ? "right" : "left";
  } else {
    edge = offset < dims.width / 2 ? "left" : "right";
  }
  return {
    edge,
    offsetMm: Math.round(offset),
    spanMm: { min: Math.min(wall.a.y, wall.b.y), max: Math.max(wall.a.y, wall.b.y) },
    line: { a: wall.a, b: wall.b },
  };
}

/**
 * Audience edge derived from a stage area's front wall (#356): unlike
 * frontFromWall (seats/plan heuristic), the audience side is the side of the
 * front wall OPPOSITE the area, so the grid is always oriented towards the
 * chosen front edge. The grid fill rectangle is the area's extent (bounding
 * box of its boundary walls' endpoints) clipped to the stage side of the
 * front line, so the 9-grid fills the stage area.
 */
export function frontFromAreaWalls(frontWall: PlanWall, boundaryWalls: PlanWall[]): StageFront {
  const pts = boundaryWalls.flatMap((w) => [w.a, w.b]);
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const horizontal =
    Math.abs(frontWall.b.x - frontWall.a.x) >= Math.abs(frontWall.b.y - frontWall.a.y);
  let edge: StageEdge;
  let offset: number;
  let spanMm: { min: number; max: number };
  if (horizontal) {
    offset = (frontWall.a.y + frontWall.b.y) / 2;
    // area above the line -> audience below it, and conversely
    edge = cy < offset ? "bottom" : "top";
    spanMm = {
      min: Math.min(frontWall.a.x, frontWall.b.x),
      max: Math.max(frontWall.a.x, frontWall.b.x),
    };
  } else {
    offset = (frontWall.a.x + frontWall.b.x) / 2;
    // area left of the line -> audience right of it, and conversely
    edge = cx < offset ? "right" : "left";
    spanMm = {
      min: Math.min(frontWall.a.y, frontWall.b.y),
      max: Math.max(frontWall.a.y, frontWall.b.y),
    };
  }
  // fill rectangle: the area bbox clipped to the stage side of the front
  // line (used for centering new zones; the grid itself re-derives its
  // definition rect from the clip polygon + front line, see generateGridZones)
  let fillRect: ZoneRect;
  switch (edge) {
    case "bottom":
      fillRect = {
        xMm: minX,
        yMm: minY,
        widthMm: maxX - minX,
        heightMm: Math.max(0, Math.min(offset, maxY) - minY),
      };
      break;
    case "top":
      fillRect = {
        xMm: minX,
        yMm: Math.max(offset, minY),
        widthMm: maxX - minX,
        heightMm: Math.max(0, maxY - Math.max(offset, minY)),
      };
      break;
    case "left":
      fillRect = {
        xMm: Math.max(offset, minX),
        yMm: minY,
        widthMm: Math.max(0, maxX - Math.max(offset, minX)),
        heightMm: maxY - minY,
      };
      break;
    case "right":
      fillRect = {
        xMm: minX,
        yMm: minY,
        widthMm: Math.max(0, Math.min(offset, maxX) - minX),
        heightMm: maxY - minY,
      };
      break;
  }
  return {
    edge,
    offsetMm: Math.round(offset),
    spanMm,
    fillRect,
    line: { a: frontWall.a, b: frontWall.b },
  };
}

/**
 * Legacy (#352, deprecated by #356): the audience edge from a wall carrying
 * the stageFront role. Kept as a fallback for plans persisted before stage
 * areas existed; new designations happen on the stage area's front edge.
 */
export function detectStageFront(
  floorplan: PlanFloorplan,
  dims: PlanDimensionsMm,
): StageFront | null {
  const wall = floorplan.walls.find((w) => w.data?.style?.role === "stageFront");
  if (!wall) return null;
  return frontFromWall(wall, floorplan.objects, dims);
}

/* ------------------------------------------------------------------------- */
/* Stage rectangle + 9-grid generation                                        */
/* ------------------------------------------------------------------------- */

/**
 * The performance area: the plan rectangle clipped to the STAGE side of the
 * stageFront line (the audience strip is excluded).
 */
export function stageRectMm(dims: PlanDimensionsMm, front: StageFront): ZoneRect {
  if (front.fillRect) return front.fillRect;
  const horizontal = front.edge === "top" || front.edge === "bottom";
  const offset = Math.max(0, Math.min(front.offsetMm, horizontal ? dims.height : dims.width));
  // Along-axis extent: the designated line's own span when known (so the
  // grid follows the line sideways), else the whole plan. A degenerate span
  // (zero-length line) falls back to the whole plan.
  const planSpan = horizontal ? dims.width : dims.height;
  const span =
    front.spanMm && front.spanMm.max - front.spanMm.min >= 1
      ? front.spanMm
      : { min: 0, max: planSpan };
  const spanSize = span.max - span.min;
  switch (front.edge) {
    case "bottom":
      return { xMm: span.min, yMm: 0, widthMm: spanSize, heightMm: offset };
    case "top":
      return { xMm: span.min, yMm: offset, widthMm: spanSize, heightMm: dims.height - offset };
    case "left":
      return { xMm: offset, yMm: span.min, widthMm: dims.width - offset, heightMm: spanSize };
    case "right":
      return { xMm: 0, yMm: span.min, widthMm: offset, heightMm: spanSize };
  }
}

/**
 * Default zone colors (#352): the Tableau-10 categorical palette (minus
 * gray) — distinguishable hues, assigned by zone number so the 9 template
 * cells are visually distinct from the moment they are generated.
 */
export const ZONE_COLOR_PALETTE = [
  "#4e79a7", // blue
  "#f28e2b", // orange
  "#e15759", // red
  "#76b7b2", // teal
  "#59a14f", // green
  "#edc948", // yellow
  "#b07aa1", // purple
  "#ff9da7", // pink
  "#9c755f", // brown
] as const;

/** Default color for a newly added zone: the least-used palette color. */
export function nextZoneColor(zones: StageZone[]): string {
  const used = new Map<string, number>();
  for (const z of zones) {
    if (z.color) used.set(z.color, (used.get(z.color) ?? 0) + 1);
  }
  let best: string = ZONE_COLOR_PALETTE[0];
  let bestCount = Infinity;
  for (const color of ZONE_COLOR_PALETTE) {
    const count = used.get(color) ?? 0;
    if (count < bestCount) {
      best = color;
      bestCount = count;
    }
  }
  return best;
}

/** The 9 template cells with their labels (#352 annex). Rows: fond→avant; cols: jardin→cour (actor's right→left). */
const GRID_CELLS = [
  {
    row: 0,
    col: 2,
    shorthand: "USL",
    name: "Upstage left",
    frName: "fond cour",
    code: "F-CO",
    number: 7,
  },
  {
    row: 0,
    col: 1,
    shorthand: "USC",
    name: "Upstage center",
    frName: "fond centre",
    code: "F-CE",
    number: 8,
  },
  {
    row: 0,
    col: 0,
    shorthand: "USR",
    name: "Upstage right",
    frName: "fond jardin",
    code: "F-JA",
    number: 9,
  },
  {
    row: 1,
    col: 2,
    shorthand: "SL",
    name: "Center left",
    frName: "milieu cour",
    code: "M-CO",
    number: 4,
  },
  {
    row: 1,
    col: 1,
    shorthand: "C",
    name: "Center stage",
    frName: "milieu centre",
    code: "M-CE",
    number: 5,
  },
  {
    row: 1,
    col: 0,
    shorthand: "SR",
    name: "Center right",
    frName: "milieu jardin",
    code: "M-JA",
    number: 6,
  },
  {
    row: 2,
    col: 2,
    shorthand: "DSL",
    name: "Downstage left",
    frName: "avant-scène cour",
    code: "A-CO",
    number: 1,
  },
  {
    row: 2,
    col: 1,
    shorthand: "DSC",
    name: "Downstage center",
    frName: "avant-scène centre",
    code: "A-CE",
    number: 2,
  },
  {
    row: 2,
    col: 0,
    shorthand: "DSR",
    name: "Downstage right",
    frName: "avant-scène jardin",
    code: "A-JA",
    number: 3,
  },
] as const;

/** Integer cell boundaries: gapless partition, no float drift (k = 0..3). */
function boundaries(start: number, size: number): [number, number, number, number] {
  return [0, 1, 2, 3].map((k) => Math.round(start + (k * size) / 3)) as [
    number,
    number,
    number,
    number,
  ];
}

/**
 * Generate the default 9-grid over the stage rectangle. Row 0 = fond
 * (upstage), row 2 = avant-scène (downstage); col 0 = jardin (actor's
 * right), col 2 = cour (actor's left). The per-edge flips encode the
 * actor-faces-the-audience perspective (#352 page-inversion rule).
 */
/**
 * Clip a polygon to an axis-aligned rectangle (Sutherland–Hodgman, #356).
 * The rectangle is the convex clip window; the subject polygon may be
 * concave (L-shaped areas). Disjoint result parts stay connected by
 * zero-width corridors along the clip boundary — invisible when filled and
 * area-neutral for centroid math. Returns [] when there is no overlap.
 */
export function clipPolygonToRect(polygon: Vec2[], rect: ZoneRect): Vec2[] {
  const x0 = rect.xMm;
  const y0 = rect.yMm;
  const x1 = rect.xMm + rect.widthMm;
  const y1 = rect.yMm + rect.heightMm;
  const halfPlanes: {
    inside: (p: Vec2) => boolean;
    intersect: (a: Vec2, b: Vec2) => Vec2;
  }[] = [
    {
      inside: (p) => p.x >= x0,
      intersect: (a, b) => {
        const t = (x0 - a.x) / (b.x - a.x);
        return { x: x0, y: a.y + t * (b.y - a.y) };
      },
    },
    {
      inside: (p) => p.x <= x1,
      intersect: (a, b) => {
        const t = (x1 - a.x) / (b.x - a.x);
        return { x: x1, y: a.y + t * (b.y - a.y) };
      },
    },
    {
      inside: (p) => p.y >= y0,
      intersect: (a, b) => {
        const t = (y0 - a.y) / (b.y - a.y);
        return { x: a.x + t * (b.x - a.x), y: y0 };
      },
    },
    {
      inside: (p) => p.y <= y1,
      intersect: (a, b) => {
        const t = (y1 - a.y) / (b.y - a.y);
        return { x: a.x + t * (b.x - a.x), y: y1 };
      },
    },
  ];
  let output = polygon;
  for (const hp of halfPlanes) {
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i];
      const prev = input[(i + input.length - 1) % input.length];
      const curIn = hp.inside(cur);
      const prevIn = hp.inside(prev);
      if (curIn) {
        if (!prevIn) output.push(hp.intersect(prev, cur));
        output.push(cur);
      } else if (prevIn) {
        output.push(hp.intersect(prev, cur));
      }
    }
    if (output.length === 0) break;
  }
  return output;
}

/**
 * Clip a polygon against a CONVEX clip polygon (Sutherland–Hodgman, #356).
 * The subject may be concave; the clip polygon may have any winding.
 * Disjoint result parts stay connected by zero-width corridors along the
 * clip boundary — invisible when filled, area-neutral for centroid math.
 */
export function clipPolygonByConvex(subject: Vec2[], clip: Vec2[]): Vec2[] {
  if (subject.length < 3 || clip.length < 3) return [];
  const orient = Math.sign(polygonSignedArea(clip)) || 1;
  let output = subject;
  for (let i = 0; i < clip.length; i++) {
    const p = clip[i];
    const q = clip[(i + 1) % clip.length];
    const ex = q.x - p.x;
    const ey = q.y - p.y;
    if (ex === 0 && ey === 0) continue;
    const inside = (x: Vec2) => (ex * (x.y - p.y) - ey * (x.x - p.x)) * orient >= -1e-9;
    const intersect = (a: Vec2, b: Vec2): Vec2 => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const denom = ex * dy - ey * dx;
      if (Math.abs(denom) < 1e-12) return { x: b.x, y: b.y };
      const t = ((a.x - p.x) * dy - (a.y - p.y) * dx) / denom;
      return { x: p.x + t * ex, y: p.y + t * ey };
    };
    const input = output;
    output = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j];
      const prev = input[(j + input.length - 1) % input.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn) {
        if (!prevIn) output.push(intersect(prev, cur));
        output.push(cur);
      } else if (prevIn) {
        output.push(intersect(prev, cur));
      }
    }
    if (output.length === 0) break;
  }
  return output;
}

/** Bounding box of a polygon, in plan mm. Null when degenerate. */
export function polygonBbox(
  polygon: Vec2[],
): { minX: number; maxX: number; minY: number; maxY: number } | null {
  if (polygon.length < 3) return null;
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/**
 * The griddable region (#356): the stage area outline clipped to the STAGE
 * side of the front line. The 9-grid definition starts from the front edge —
 * nothing is painted on the audience side, whenever the front line crosses
 * the area (interior or diagonal front wall).
 */
export function stageSideClipPolygon(polygon: Vec2[], front: StageFront): Vec2[] {
  const BIG = 10_000_000;
  const o = front.offsetMm;
  switch (front.edge) {
    case "bottom": // audience at high y: stage side is y <= offset
      return clipPolygonToRect(polygon, {
        xMm: -BIG,
        yMm: -BIG,
        widthMm: 2 * BIG,
        heightMm: BIG + o,
      });
    case "top": // audience at low y: stage side is y >= offset
      return clipPolygonToRect(polygon, { xMm: -BIG, yMm: o, widthMm: 2 * BIG, heightMm: BIG });
    case "left": // audience at low x: stage side is x >= offset
      return clipPolygonToRect(polygon, { xMm: o, yMm: -BIG, widthMm: BIG, heightMm: 2 * BIG });
    case "right": // audience at high x: stage side is x <= offset
      return clipPolygonToRect(polygon, {
        xMm: -BIG,
        yMm: -BIG,
        widthMm: BIG + o,
        heightMm: 2 * BIG,
      });
  }
}

export function generateGridZones(dims: PlanDimensionsMm, front: StageFront): StageZone[] {
  const areaPolygon = front.clipPolygon && front.clipPolygon.length >= 3 ? front.clipPolygon : null;
  const line = front.line;
  const lineLen = line ? Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y) : 0;

  // #356: stage area + front wall geometry — generate in the FRONT-EDGE
  // frame: rows parallel to the edge, columns orthogonal to it, definition
  // anchored on the line (the downstage row touches the front edge).
  if (areaPolygon && line && lineLen > 1e-6) {
    return gridZonesInFrontFrame(areaPolygon, front, lineLen);
  }

  let stage: ZoneRect;
  let clip: Vec2[] | null = null;
  if (areaPolygon) {
    // axis-aligned fallback (no wall geometry): area clipped to the stage
    // side of the front line, definition rect anchored on the line
    clip = stageSideClipPolygon(areaPolygon, front);
    const bbox = polygonBbox(clip);
    if (!bbox || polygonArea(clip) < 1) return [];
    const o = front.offsetMm;
    switch (front.edge) {
      case "bottom":
        stage = {
          xMm: bbox.minX,
          yMm: bbox.minY,
          widthMm: bbox.maxX - bbox.minX,
          heightMm: o - bbox.minY,
        };
        break;
      case "top":
        stage = {
          xMm: bbox.minX,
          yMm: o,
          widthMm: bbox.maxX - bbox.minX,
          heightMm: bbox.maxY - o,
        };
        break;
      case "left":
        stage = {
          xMm: o,
          yMm: bbox.minY,
          widthMm: bbox.maxX - o,
          heightMm: bbox.maxY - bbox.minY,
        };
        break;
      case "right":
        stage = {
          xMm: bbox.minX,
          yMm: bbox.minY,
          widthMm: o - bbox.minX,
          heightMm: bbox.maxY - bbox.minY,
        };
        break;
    }
    if (stage.widthMm < 1 || stage.heightMm < 1) return [];
  } else {
    stage = stageRectMm(dims, front);
  }
  const xs = boundaries(stage.xMm, stage.widthMm);
  const ys = boundaries(stage.yMm, stage.heightMm);

  const zones: StageZone[] = [];
  for (const cell of GRID_CELLS) {
    const { row, col } = cell;
    let x0: number, x1: number, y0: number, y1: number;
    switch (front.edge) {
      case "bottom":
        // audience at high y: fond at low y; actor's left (cour) at high x
        x0 = xs[col];
        x1 = xs[col + 1];
        y0 = ys[row];
        y1 = ys[row + 1];
        break;
      case "top":
        // audience at low y: avant at low y; cour at low x
        x0 = xs[2 - col];
        x1 = xs[3 - col];
        y0 = ys[2 - row];
        y1 = ys[3 - row];
        break;
      case "left":
        // audience at low x: avant at low x; cour at high y
        x0 = xs[2 - row];
        x1 = xs[3 - row];
        y0 = ys[col];
        y1 = ys[col + 1];
        break;
      case "right":
        // audience at high x: avant at high x; cour at low y
        x0 = xs[row];
        x1 = xs[row + 1];
        y0 = ys[2 - col];
        y1 = ys[3 - col];
        break;
    }
    const base = gridCellBase(cell);
    if (!clip) {
      zones.push({ ...base, rect: { xMm: x0, yMm: y0, widthMm: x1 - x0, heightMm: y1 - y0 } });
      continue;
    }
    pushClippedCell(
      zones,
      base,
      clipPolygonToRect(clip, {
        xMm: x0,
        yMm: y0,
        widthMm: x1 - x0,
        heightMm: y1 - y0,
      }),
    );
  }
  return zones;
}

/** Common fields of a generated 9-grid cell (#352). */
function gridCellBase(cell: (typeof GRID_CELLS)[number]) {
  return {
    id: `grid-${cell.shorthand.toLowerCase()}`,
    name: cell.name,
    shorthand: cell.shorthand,
    frName: cell.frName,
    code: cell.code,
    number: cell.number,
    kind: "grid" as const,
    color: ZONE_COLOR_PALETTE[cell.number - 1],
  };
}

/**
 * Push a grid cell clipped to a region (#356): rounds the outline to integer
 * mm, drops rounding duplicates, and stores the outline in `points` with
 * `rect` as its bounding box. Skips degenerate/empty clips.
 */
function pushClippedCell(
  zones: StageZone[],
  base: ReturnType<typeof gridCellBase>,
  clipped: Vec2[],
): void {
  if (clipped.length < 3 || polygonArea(clipped) < 1) return;
  const pts = clipped.map((p) => ({ xMm: Math.round(p.x), yMm: Math.round(p.y) }));
  const deduped = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return p.xMm !== q.xMm || p.yMm !== q.yMm;
  });
  if (deduped.length < 3) return;
  const minX = Math.min(...deduped.map((p) => p.xMm));
  const maxX = Math.max(...deduped.map((p) => p.xMm));
  const minY = Math.min(...deduped.map((p) => p.yMm));
  const maxY = Math.max(...deduped.map((p) => p.yMm));
  if (maxX - minX < 1 || maxY - minY < 1) return;
  zones.push({
    ...base,
    rect: { xMm: minX, yMm: minY, widthMm: maxX - minX, heightMm: maxY - minY },
    points: deduped,
  });
}

/**
 * Generate the 9-grid in the front-edge frame (#356): the grid axes are the
 * front wall direction (rows parallel to the edge) and its normal (columns
 * orthogonal to the edge), so cells are orthogonal to the front edge whatever
 * its angle. The griddable region is the area clipped to the stage side of
 * the TRUE front line; the definition is anchored on the line (s = 0) and
 * extends upstage to the region's far edge. Cell (row, col): row 0 = upstage
 * (far from the line), row 2 = downstage (touching the line); col 0 = actor's
 * right (jardin), col 2 = actor's left (cour) — the actor faces the audience.
 */
function gridZonesInFrontFrame(
  areaPolygon: Vec2[],
  front: StageFront,
  lineLen: number,
): StageZone[] {
  const line = front.line!;
  const a = line.a;
  const d = { x: (line.b.x - a.x) / lineLen, y: (line.b.y - a.y) / lineLen };
  const mid = { x: (a.x + line.b.x) / 2, y: (a.y + line.b.y) / 2 };
  const bbox = polygonBbox(areaPolygon);
  const c = bbox ? { x: (bbox.minX + bbox.maxX) / 2, y: (bbox.minY + bbox.maxY) / 2 } : mid;
  // upstage normal: perpendicular to the edge, pointing toward the area
  let n = { x: -d.y, y: d.x };
  const sideDot = (c.x - mid.x) * n.x + (c.y - mid.y) * n.y;
  if (sideDot < -1e-6) {
    n = { x: d.y, y: -d.x };
  } else if (Math.abs(sideDot) <= 1e-6) {
    // tie: the front line crosses the area center — follow the edge
    // derivation so the audience side does not depend on the wall's draw
    // direction
    const upstageByEdge = {
      bottom: { x: 0, y: -1 },
      top: { x: 0, y: 1 },
      left: { x: 1, y: 0 },
      right: { x: -1, y: 0 },
    }[front.edge];
    if (n.x * upstageByEdge.x + n.y * upstageByEdge.y < 0) n = { x: d.y, y: -d.x };
  }
  const f = { x: -n.x, y: -n.y }; // the actor faces the audience
  const L = { x: f.y, y: -f.x }; // actor's left (screen coords, y down)

  // griddable region: area clipped to the stage side of the true front line
  const BIG = 10_000_000;
  const halfPlaneQuad = [
    { x: a.x - BIG * d.x, y: a.y - BIG * d.y },
    { x: a.x + BIG * d.x, y: a.y + BIG * d.y },
    { x: a.x + BIG * d.x + BIG * n.x, y: a.y + BIG * d.y + BIG * n.y },
    { x: a.x - BIG * d.x + BIG * n.x, y: a.y - BIG * d.y + BIG * n.y },
  ];
  const region = clipPolygonByConvex(areaPolygon, halfPlaneQuad);
  if (region.length < 3 || polygonArea(region) < 1) return [];

  // project the region on the frame axes: u along the actor's left, s along
  // the upstage normal (s = 0 on the front line)
  let uMin = Infinity;
  let uMax = -Infinity;
  let sMax = -Infinity;
  for (const p of region) {
    const rx = p.x - a.x;
    const ry = p.y - a.y;
    const u = rx * L.x + ry * L.y;
    const s = rx * n.x + ry * n.y;
    uMin = Math.min(uMin, u);
    uMax = Math.max(uMax, u);
    sMax = Math.max(sMax, s);
  }
  const uSpan = uMax - uMin;
  const depth = sMax;
  if (uSpan < 1 || depth < 1) return [];
  const P = (u: number, s: number): Vec2 => ({
    x: a.x + u * L.x + s * n.x,
    y: a.y + u * L.y + s * n.y,
  });

  const zones: StageZone[] = [];
  for (const cell of GRID_CELLS) {
    const u0 = uMin + (cell.col * uSpan) / 3;
    const u1 = u0 + uSpan / 3;
    const s0 = ((2 - cell.row) * depth) / 3;
    const s1 = s0 + depth / 3;
    const quad = [P(u0, s0), P(u1, s0), P(u1, s1), P(u0, s1)];
    pushClippedCell(zones, gridCellBase(cell), clipPolygonByConvex(region, quad));
  }
  return zones;
}

/* ------------------------------------------------------------------------- */
/* Pose → zone derivation + labels                                            */
/* ------------------------------------------------------------------------- */

/**
 * Flat Konva outline points for a zone (#356): the clipped polygon when the
 * zone has one, null for plain rectangle zones.
 */
export function zoneOutlinePoints(zone: StageZone): number[] | null {
  return zone.points && zone.points.length >= 3 ? zone.points.flatMap((p) => [p.xMm, p.yMm]) : null;
}

/**
 * Label anchor for a zone (#356): the centroid of the PAINTED outline when
 * the zone is a clipped polygon (so the label centers on the visible part,
 * excluding the overflow clipped away), else the rectangle center.
 */
export function zoneLabelCenter(zone: StageZone): { xMm: number; yMm: number } {
  if (zone.points && zone.points.length >= 3) {
    const c = polygonCentroid(zone.points.map((p) => ({ x: p.xMm, y: p.yMm })));
    return { xMm: c.x, yMm: c.y };
  }
  return {
    xMm: zone.rect.xMm + zone.rect.widthMm / 2,
    yMm: zone.rect.yMm + zone.rect.heightMm / 2,
  };
}

/**
 * The zone containing a point (element centers are poses). Containment is
 * half-open [x, x+w) × [y, y+h) so shared edges never double-belong.
 * Overlap resolution (#352): named zones (functional/custom) win over grid
 * cells; among same-kind zones the smallest area wins. Null when the point
 * is outside every zone (e.g. in the audience strip).
 */
export function zoneAtPoint(zones: StageZone[], xMm: number, yMm: number): StageZone | null {
  const contains = (z: StageZone) =>
    z.points && z.points.length >= 3
      ? pointInPolygon(
          { x: xMm, y: yMm },
          z.points.map((p) => ({ x: p.xMm, y: p.yMm })),
          1,
        )
      : xMm >= z.rect.xMm &&
        xMm < z.rect.xMm + z.rect.widthMm &&
        yMm >= z.rect.yMm &&
        yMm < z.rect.yMm + z.rect.heightMm;
  const containing = zones.filter(contains);
  if (containing.length === 0) return null;
  const area = (z: StageZone) =>
    z.points && z.points.length >= 3
      ? polygonArea(z.points.map((p) => ({ x: p.xMm, y: p.yMm })))
      : z.rect.widthMm * z.rect.heightMm;
  const rank = (z: StageZone) => (z.kind === "grid" ? 1 : 0);
  return containing.sort((a, b) => rank(a) - rank(b) || area(a) - area(b))[0];
}

/** Map an i18next language tag ("en", "fr-FR", …) to the zone label language. */
export function zoneLabelLangForLanguage(language: string): ZoneLabelLang {
  return language.toLowerCase().startsWith("fr") ? "fr" : "en";
}

/**
 * Display label for a zone. en → shorthand (fallback name); fr → frName
 * (fallback name); both → "SHORTHAND · frName" when a French name exists.
 */
export function zoneLabel(zone: StageZone, lang: ZoneLabelLang): string {
  switch (lang) {
    case "en":
      return zone.shorthand ?? zone.name;
    case "fr":
      return zone.frName ?? zone.name;
    case "both":
      return zone.frName
        ? `${zone.shorthand ?? zone.name} · ${zone.frName}`
        : (zone.shorthand ?? zone.name);
  }
}

/* ------------------------------------------------------------------------- */
/* Zone editing (#352 milestone 3)                                            */
/* ------------------------------------------------------------------------- */

export type ZoneEdge = "left" | "right" | "top" | "bottom";

/** minimum zone width/height when resizing, in mm */
export const MIN_ZONE_MM = 100;

/** Translate a zone by a delta (named zones move freely on the canvas). */
export function moveZone(zones: StageZone[], id: string, dxMm: number, dyMm: number): StageZone[] {
  const dx = Math.round(dxMm);
  const dy = Math.round(dyMm);
  if (dx === 0 && dy === 0) return zones;
  return zones.map((z) =>
    z.id === id
      ? {
          ...z,
          rect: { ...z.rect, xMm: z.rect.xMm + dx, yMm: z.rect.yMm + dy },
          points: z.points?.map((p) => ({ xMm: p.xMm + dx, yMm: p.yMm + dy })),
        }
      : z,
  );
}

function edgeCoord(zone: StageZone, edge: ZoneEdge): number {
  switch (edge) {
    case "left":
      return zone.rect.xMm;
    case "right":
      return zone.rect.xMm + zone.rect.widthMm;
    case "top":
      return zone.rect.yMm;
    case "bottom":
      return zone.rect.yMm + zone.rect.heightMm;
  }
}

/** Set one edge to an absolute coordinate, clamped to the minimum size. */
function applyEdge(zone: StageZone, edge: ZoneEdge, coord: number): StageZone {
  const r = zone.rect;
  const c = Math.round(coord);
  switch (edge) {
    case "left": {
      const x = Math.min(c, r.xMm + r.widthMm - MIN_ZONE_MM);
      return { ...zone, rect: { ...r, xMm: x, widthMm: r.xMm + r.widthMm - x } };
    }
    case "right": {
      const x2 = Math.max(c, r.xMm + MIN_ZONE_MM);
      return { ...zone, rect: { ...r, widthMm: x2 - r.xMm } };
    }
    case "top": {
      const y = Math.min(c, r.yMm + r.heightMm - MIN_ZONE_MM);
      return { ...zone, rect: { ...r, yMm: y, heightMm: r.yMm + r.heightMm - y } };
    }
    case "bottom": {
      const y2 = Math.max(c, r.yMm + MIN_ZONE_MM);
      return { ...zone, rect: { ...r, heightMm: y2 - r.yMm } };
    }
  }
}

/**
 * Grid-cell edges colinear AND connected to the dragged edge (#352 hybrid
 * decision): wall-vertex semantics generalized to segments — dragging one
 * segment of a boundary line moves every grid-cell edge on that connected
 * line, so the grid stays a gapless partition. Named zones never link.
 * Returns zone id → which of its edges sits on the line (target excluded).
 */
function connectedGridEdges(
  zones: StageZone[],
  target: StageZone,
  edge: ZoneEdge,
  oldCoord: number,
): Map<string, ZoneEdge> {
  const vertical = edge === "left" || edge === "right";
  const rangeOf = (z: StageZone): [number, number] =>
    vertical
      ? [z.rect.yMm, z.rect.yMm + z.rect.heightMm]
      : [z.rect.xMm, z.rect.xMm + z.rect.widthMm];
  const candidates = (): ZoneEdge[] => (vertical ? ["left", "right"] : ["top", "bottom"]);

  const linked = new Map<string, ZoneEdge>();
  const ranges: [number, number][] = [rangeOf(target)];
  let changed = true;
  while (changed) {
    changed = false;
    for (const z of zones) {
      if (z.kind !== "grid" || z.id === target.id || linked.has(z.id)) continue;
      // clipped cells (#356) keep their polygon outline: no linked edge drag
      if (z.points && z.points.length >= 3) continue;
      for (const e of candidates()) {
        if (edgeCoord(z, e) !== oldCoord) continue;
        const [a, b] = rangeOf(z);
        // overlap OR touch (grid rows share exact boundaries)
        if (ranges.some(([c, d]) => a <= d && c <= b)) {
          linked.set(z.id, e);
          ranges.push([a, b]);
          changed = true;
          break;
        }
      }
    }
  }
  return linked;
}

/**
 * Set one edge of a zone to an absolute position (mm). Named zones resize
 * independently; grid cells drag their whole connected boundary line along
 * (hybrid linked edges, #352 decision). The edge cannot cross the opposite
 * edge (MIN_ZONE_MM clamp, applied per zone). Returns the input array
 * unchanged when the position is a no-op.
 */
export function resizeZoneEdge(
  zones: StageZone[],
  id: string,
  edge: ZoneEdge,
  positionMm: number,
): StageZone[] {
  const target = zones.find((z) => z.id === id);
  if (!target) return zones;
  // clipped cells (#356) are reshaped by regenerating the grid, not by
  // dragging bbox edges (the polygon outline would not follow)
  if (target.points && target.points.length >= 3) return zones;
  const oldCoord = edgeCoord(target, edge);
  const resized = applyEdge(target, edge, positionMm);
  const newCoord = edgeCoord(resized, edge);
  if (newCoord === oldCoord) return zones;
  if (target.kind !== "grid") {
    return zones.map((z) => (z.id === id ? resized : z));
  }
  const linked = connectedGridEdges(zones, target, edge, oldCoord);
  return zones.map((z) => {
    if (z.id === id) return resized;
    const linkedEdge = linked.get(z.id);
    return linkedEdge ? applyEdge(z, linkedEdge, newCoord) : z;
  });
}

/**
 * The edge of a zone whose segment is within `tolerance` mm of a point
 * (editor edge-handle hit test). Point-to-segment distance, so grabbing
 * near a corner can match two edges — the first match wins.
 */
export function zoneEdgeNear(
  zone: StageZone,
  p: { x: number; y: number },
  tolerance: number,
): ZoneEdge | null {
  if (zone.points && zone.points.length >= 3) return null;
  const r = zone.rect;
  const segments: { edge: ZoneEdge; ax: number; ay: number; bx: number; by: number }[] = [
    { edge: "left", ax: r.xMm, ay: r.yMm, bx: r.xMm, by: r.yMm + r.heightMm },
    {
      edge: "right",
      ax: r.xMm + r.widthMm,
      ay: r.yMm,
      bx: r.xMm + r.widthMm,
      by: r.yMm + r.heightMm,
    },
    { edge: "top", ax: r.xMm, ay: r.yMm, bx: r.xMm + r.widthMm, by: r.yMm },
    {
      edge: "bottom",
      ax: r.xMm,
      ay: r.yMm + r.heightMm,
      bx: r.xMm + r.widthMm,
      by: r.yMm + r.heightMm,
    },
  ];
  for (const s of segments) {
    const dx = s.bx - s.ax;
    const dy = s.by - s.ay;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - s.ax) * dx + (p.y - s.ay) * dy) / len2));
    const cx = s.ax + t * dx;
    const cy = s.ay + t * dy;
    if (Math.hypot(p.x - cx, p.y - cy) <= tolerance) return s.edge;
  }
  return null;
}

/* ------------------------------------------------------------------------- */
/* Audience edge resolution with fallbacks (#352, real-world plans)           */
/* ------------------------------------------------------------------------- */

export type StageFrontSource = "area" | "wall" | "seats" | "default";

export interface ResolvedStageFront {
  front: StageFront;
  source: StageFrontSource;
  /** the stage area id when source is "area" (#356) */
  areaId?: string;
}

/**
 * Resolve the audience edge for the grid template, with fallbacks:
 *   1. "area"    — the front edge of the area flagged as stage (#356),
 *   2. "wall"    — legacy stageFront-role wall (pre-#356 plans),
 *   3. "seats"   — the seat objects: audience side = plan edge nearest the
 *      seat centroid; offset = the seat strip boundary so the audience strip
 *      is not gridded,
 *   4. "default" — audience at the bottom edge (plan convention: y down,
 *      audience strip at the front), full plan rect.
 */
export function resolveStageFront(
  floorplan: PlanFloorplan,
  dims: PlanDimensionsMm,
): ResolvedStageFront {
  const stageArea = floorplan.areas.find((a) => a.data?.isStage);
  const frontWallId = stageArea?.data?.frontWallId;
  if (frontWallId && stageArea) {
    const wall = floorplan.walls.find((w) => w.id === frontWallId);
    if (wall) {
      const boundaryWalls = floorplan.walls.filter((w) => stageArea.wallIds.includes(w.id));
      const front =
        boundaryWalls.length > 0
          ? frontFromAreaWalls(wall, boundaryWalls)
          : frontFromWall(wall, floorplan.objects, dims);
      return { front, source: "area", areaId: stageArea.id };
    }
  }

  const exact = detectStageFront(floorplan, dims);
  if (exact) return { front: exact, source: "wall" };

  const seats = floorplan.objects.filter((o) => o.kind === "seat");
  if (seats.length > 0) {
    const cx = seats.reduce((s, o) => s + o.xMm + o.widthMm / 2, 0) / seats.length;
    const cy = seats.reduce((s, o) => s + o.yMm + o.heightMm / 2, 0) / seats.length;
    const distances: [StageEdge, number][] = [
      ["top", cy],
      ["bottom", dims.height - cy],
      ["left", cx],
      ["right", dims.width - cx],
    ];
    distances.sort((a, b) => a[1] - b[1]);
    const edge = distances[0][0];
    let offset: number;
    switch (edge) {
      case "bottom":
        offset = Math.min(...seats.map((o) => o.yMm));
        break;
      case "top":
        offset = Math.max(...seats.map((o) => o.yMm + o.heightMm));
        break;
      case "left":
        offset = Math.max(...seats.map((o) => o.xMm + o.widthMm));
        break;
      case "right":
        offset = Math.min(...seats.map((o) => o.xMm));
        break;
    }
    const size = edge === "top" || edge === "bottom" ? dims.height : dims.width;
    return {
      front: { edge, offsetMm: Math.max(0, Math.min(Math.round(offset), size)) },
      source: "seats",
    };
  }

  return { front: { edge: "bottom", offsetMm: dims.height }, source: "default" };
}

/* ------------------------------------------------------------------------- */
/* Stage area front edge (#356)                                               */
/* ------------------------------------------------------------------------- */

/**
 * Auto-pick the front edge of a stage area: the boundary wall nearest the
 * seat centroid when seats exist, else the bottom-most wall (audience-at-
 * bottom convention); ties break toward the longer wall. Returns null when
 * the area has no boundary walls.
 */
export function pickFrontWallId(
  wallIds: string[],
  walls: PlanWall[],
  objects: PlanObject[],
): string | null {
  const candidates = walls.filter((w) => wallIds.includes(w.id));
  if (candidates.length === 0) return null;
  const mid = (w: PlanWall) => ({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 });
  const len = (w: PlanWall) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const seats = objects.filter((o) => o.kind === "seat");
  if (seats.length > 0) {
    const cx = seats.reduce((s, o) => s + o.xMm + o.widthMm / 2, 0) / seats.length;
    const cy = seats.reduce((s, o) => s + o.yMm + o.heightMm / 2, 0) / seats.length;
    const dist = (w: PlanWall) => Math.hypot(mid(w).x - cx, mid(w).y - cy);
    return [...candidates].sort((a, b) => dist(a) - dist(b) || len(b) - len(a))[0].id;
  }
  const avgY = (w: PlanWall) => (w.a.y + w.b.y) / 2;
  return [...candidates].sort((a, b) => avgY(b) - avgY(a) || len(b) - len(a))[0].id;
}

/**
 * Purple triangle marker points for a stage area's front edge (#356): a
 * small triangle whose axis is orthogonal to the front wall, sitting on the
 * wall's midpoint and pointing away from the area (toward the audience).
 * Returns null for degenerate geometry.
 * Format: flat Konva Line points [x1, y1, x2, y2, x3, y3].
 */
export function frontMarkerPoints(polygon: Vec2[], wall: { a: Vec2; b: Vec2 }): number[] | null {
  if (polygon.length < 3) return null;
  const mx = (wall.a.x + wall.b.x) / 2;
  const my = (wall.a.y + wall.b.y) / 2;
  const cx = polygon.reduce((s, p) => s + p.x, 0) / polygon.length;
  const cy = polygon.reduce((s, p) => s + p.y, 0) / polygon.length;
  // wall direction and its normal; the normal is oriented away from the area
  const wdx = wall.b.x - wall.a.x;
  const wdy = wall.b.y - wall.a.y;
  const wlen = Math.hypot(wdx, wdy);
  if (wlen < 1e-6) return null;
  let nx = -wdy / wlen;
  let ny = wdx / wlen;
  if (nx * (mx - cx) + ny * (my - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  if (Math.hypot(mx - cx, my - cy) < 1e-6) return null;
  const ux = wdx / wlen; // along the edge (triangle base direction)
  const uy = wdy / wlen;
  const tip = { x: mx + nx * 350, y: my + ny * 350 };
  const base = { x: mx + nx * 80, y: my + ny * 80 };
  const half = 140;
  return [
    tip.x,
    tip.y,
    base.x + ux * half,
    base.y + uy * half,
    base.x - ux * half,
    base.y - uy * half,
  ];
}
