/**
 * Area template library (#330 phase 2, renamed #356): built-in presets stamped into the
 * plan by drag & drop (or click-to-place). A template is a set of walls
 * relative to its top-left corner plus an optional floor material applied
 * to the derived area after stamping. Stamping uses the package's
 * `addWalls` batch command, so endpoints weld to existing walls and the
 * whole stamp is a single undo step.
 *
 * Extension point: user-saved templates (persist a derived area as a
 * template) would plug into the same `AreaTemplate` shape.
 */

import type { StampWall, Vec2 } from "@marivo/floorplan";
import type { WallPayload } from "./floorplan-bridge.lib";
import { WALL_THICKNESS_MM } from "./stage-state.lib";

export interface AreaTemplate {
  id: string;
  /** i18n key under `floorplanEditor.` */
  nameKey: string;
  /** bounding box, mm — kept as multiples of 500 so centers land on the grid */
  widthMm: number;
  heightMm: number;
  floorMaterial?: string;
  /** walls relative to the template's top-left corner (0, 0) */
  walls: { a: Vec2; b: Vec2 }[];
}

const rectWalls = (w: number, h: number): { a: Vec2; b: Vec2 }[] => [
  { a: { x: 0, y: 0 }, b: { x: w, y: 0 } },
  { a: { x: w, y: 0 }, b: { x: w, y: h } },
  { a: { x: w, y: h }, b: { x: 0, y: h } },
  { a: { x: 0, y: h }, b: { x: 0, y: 0 } },
];

/** 6000x4000 with a 2000x2000 notch cut from the bottom-left corner. */
const lShapeWalls = (): { a: Vec2; b: Vec2 }[] => [
  { a: { x: 0, y: 0 }, b: { x: 6000, y: 0 } },
  { a: { x: 6000, y: 0 }, b: { x: 6000, y: 4000 } },
  { a: { x: 6000, y: 4000 }, b: { x: 2000, y: 4000 } },
  { a: { x: 2000, y: 4000 }, b: { x: 2000, y: 2000 } },
  { a: { x: 2000, y: 2000 }, b: { x: 0, y: 2000 } },
  { a: { x: 0, y: 2000 }, b: { x: 0, y: 0 } },
];

export const AREA_TEMPLATES: AreaTemplate[] = [
  {
    id: "small",
    nameKey: "template_small",
    widthMm: 4000,
    heightMm: 3000,
    floorMaterial: "parquet",
    walls: rectWalls(4000, 3000),
  },
  {
    id: "medium",
    nameKey: "template_medium",
    widthMm: 6000,
    heightMm: 4000,
    floorMaterial: "concrete",
    walls: rectWalls(6000, 4000),
  },
  {
    id: "large",
    nameKey: "template_large",
    widthMm: 8000,
    heightMm: 5000,
    walls: rectWalls(8000, 5000),
  },
  {
    id: "lshape",
    nameKey: "template_lshape",
    widthMm: 6000,
    heightMm: 4000,
    floorMaterial: "stageBlack",
    walls: lShapeWalls(),
  },
];

export function findTemplate(id: string): AreaTemplate | undefined {
  return AREA_TEMPLATES.find((t) => t.id === id);
}

/** Center of the template's bounding box — the point that follows the cursor. */
export function templateCenter(t: AreaTemplate): Vec2 {
  return { x: t.widthMm / 2, y: t.heightMm / 2 };
}

/** Template walls translated so the template's center sits at `center`. */
export function templateWallsAt(t: AreaTemplate, center: Vec2): StampWall<WallPayload>[] {
  const c = templateCenter(t);
  const dx = center.x - c.x;
  const dy = center.y - c.y;
  return t.walls.map((w) => ({
    a: { x: w.a.x + dx, y: w.a.y + dy },
    b: { x: w.b.x + dx, y: w.b.y + dy },
    thickness: WALL_THICKNESS_MM,
    data: { semantics: { type: "wall" } },
  }));
}
