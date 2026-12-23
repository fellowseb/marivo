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
  /**
   * bounding box, mm — rectangle presets stay on the 500mm grid; polygon
   * presets snap their vertices to the 250mm grid
   */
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

/**
 * Regular-polygon walls (circle, hexagon), vertices snapped to the 250mm
 * grid and normalized so the bounding box starts at (0, 0).
 */
const polygonWalls = (
  sides: number,
  radiusMm: number,
): { walls: { a: Vec2; b: Vec2 }[]; widthMm: number; heightMm: number } => {
  const pts = Array.from({ length: sides }, (_, i) => {
    const angle = ((360 / sides) * i * Math.PI) / 180;
    return {
      x: Math.round((radiusMm * Math.cos(angle)) / 250) * 250,
      y: Math.round((radiusMm * Math.sin(angle)) / 250) * 250,
    };
  });
  const minX = Math.min(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxX = Math.max(...pts.map((p) => p.x));
  const maxY = Math.max(...pts.map((p) => p.y));
  const normalized = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  return {
    walls: normalized.map((p, i) => ({ a: p, b: normalized[(i + 1) % sides] })),
    widthMm: maxX - minX,
    heightMm: maxY - minY,
  };
};

const circle = polygonWalls(24, 2500);
const hexagon = polygonWalls(6, 2500);

export const AREA_TEMPLATES: AreaTemplate[] = [
  {
    id: "square",
    nameKey: "template_square",
    widthMm: 5000,
    heightMm: 5000,
    floorMaterial: "parquet",
    walls: rectWalls(5000, 5000),
  },
  {
    id: "circle",
    nameKey: "template_circle",
    widthMm: circle.widthMm,
    heightMm: circle.heightMm,
    floorMaterial: "concrete",
    walls: circle.walls,
  },
  {
    id: "hexagon",
    nameKey: "template_hexagon",
    widthMm: hexagon.widthMm,
    heightMm: hexagon.heightMm,
    walls: hexagon.walls,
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
