/**
 * Stage zones (#352, milestone 1 — pure math, no UI, no persistence yet).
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
 * The StageZone interface is webapp-local for now; milestone 2 aligns it
 * with the API zod schema (persisted in the stage-plan state).
 */

import type { PlanDimensionsMm, PlanFloorplan } from "./stage-plan.models";

export type ZoneKind = "grid" | "functional" | "custom";
export type StageEdge = "top" | "right" | "bottom" | "left";
export type ZoneLabelLang = "en" | "fr" | "both";

export interface ZoneRect {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface StageZone {
  id: string;
  name: string;
  /** EN shorthand ("DSL"); optional on custom zones */
  shorthand?: string;
  /** French name ("avant-scène cour"); defaults to `name` when absent */
  frName?: string;
  /** compact FR code ("A-CO") */
  code?: string;
  /** numbered zone 1–9 (grid template only) */
  number?: number;
  kind: ZoneKind;
  rect: ZoneRect;
  color?: string;
}

/** The audience edge: which plan edge the public sits on + the stageFront line offset. */
export interface StageFront {
  edge: StageEdge;
  /** position of the stageFront line along the perpendicular axis, in mm */
  offsetMm: number;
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
export function detectStageFront(
  floorplan: PlanFloorplan,
  dims: PlanDimensionsMm,
): StageFront | null {
  const wall = floorplan.walls.find((w) => w.data?.style?.role === "stageFront");
  if (!wall) return null;

  const horizontal = Math.abs(wall.b.x - wall.a.x) >= Math.abs(wall.b.y - wall.a.y);
  const seats = floorplan.objects.filter((o) => o.kind === "seat");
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
    return { edge, offsetMm: Math.round(offset) };
  }

  const offset = (wall.a.x + wall.b.x) / 2;
  let edge: StageEdge;
  if (seats.length > 0) {
    const avgX = seats.reduce((s, o) => s + seatCenter(o).x, 0) / seats.length;
    edge = avgX > offset ? "right" : "left";
  } else {
    edge = offset < dims.width / 2 ? "left" : "right";
  }
  return { edge, offsetMm: Math.round(offset) };
}

/* ------------------------------------------------------------------------- */
/* Stage rectangle + 9-grid generation                                        */
/* ------------------------------------------------------------------------- */

/**
 * The performance area: the plan rectangle clipped to the STAGE side of the
 * stageFront line (the audience strip is excluded).
 */
export function stageRectMm(dims: PlanDimensionsMm, front: StageFront): ZoneRect {
  const offset = Math.max(
    0,
    Math.min(
      front.offsetMm,
      front.edge === "top" || front.edge === "bottom" ? dims.height : dims.width,
    ),
  );
  switch (front.edge) {
    case "bottom":
      return { xMm: 0, yMm: 0, widthMm: dims.width, heightMm: offset };
    case "top":
      return { xMm: 0, yMm: offset, widthMm: dims.width, heightMm: dims.height - offset };
    case "left":
      return { xMm: offset, yMm: 0, widthMm: dims.width - offset, heightMm: dims.height };
    case "right":
      return { xMm: 0, yMm: 0, widthMm: offset, heightMm: dims.height };
  }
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
export function generateGridZones(dims: PlanDimensionsMm, front: StageFront): StageZone[] {
  const stage = stageRectMm(dims, front);
  const xs = boundaries(stage.xMm, stage.widthMm);
  const ys = boundaries(stage.yMm, stage.heightMm);

  return GRID_CELLS.map((cell) => {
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
    return {
      id: `grid-${cell.shorthand.toLowerCase()}`,
      name: cell.name,
      shorthand: cell.shorthand,
      frName: cell.frName,
      code: cell.code,
      number: cell.number,
      kind: "grid",
      rect: { xMm: x0, yMm: y0, widthMm: x1 - x0, heightMm: y1 - y0 },
    };
  });
}

/* ------------------------------------------------------------------------- */
/* Pose → zone derivation + labels                                            */
/* ------------------------------------------------------------------------- */

/**
 * The zone containing a point (element centers are poses). Containment is
 * half-open [x, x+w) × [y, y+h) so shared edges never double-belong.
 * Overlap resolution (#352): named zones (functional/custom) win over grid
 * cells; among same-kind zones the smallest area wins. Null when the point
 * is outside every zone (e.g. in the audience strip).
 */
export function zoneAtPoint(zones: StageZone[], xMm: number, yMm: number): StageZone | null {
  const containing = zones.filter(
    (z) =>
      xMm >= z.rect.xMm &&
      xMm < z.rect.xMm + z.rect.widthMm &&
      yMm >= z.rect.yMm &&
      yMm < z.rect.yMm + z.rect.heightMm,
  );
  if (containing.length === 0) return null;
  const area = (z: StageZone) => z.rect.widthMm * z.rect.heightMm;
  const rank = (z: StageZone) => (z.kind === "grid" ? 1 : 0);
  return containing.sort((a, b) => rank(a) - rank(b) || area(a) - area(b))[0];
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
