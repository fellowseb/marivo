/**
 * Bridge between the persisted floorplan (schema v2, #330) and the
 * @marivo/floorplan package model, plus the editor-only helpers: floor
 * material catalog, seat factory, area hit-testing and the editor history
 * (which also covers the non-wall objects, unlike the package history).
 */

import {
  Floorplan,
  dist,
  pointInPolygon,
  type FloorplanJSON,
  type Room,
  type Vec2,
  type Wall,
} from "@marivo/floorplan";
import type {
  FloorplanArea,
  FloorplanWall,
  PlanFloorplan,
  PlanObject,
  StageOpening,
  StageZone,
} from "./stage-plan.models";
import { ARMCHAIR_SIZE_MM } from "./stage-state.lib";

/** Marivo payloads carried by walls and areas (#330, renamed #356). */
export type WallPayload = NonNullable<FloorplanWall["data"]>;
export type AreaPayload = NonNullable<FloorplanArea["data"]>;
// The @marivo/floorplan package keeps its internal Room naming (#356): the
// bridge below is the translation layer between persisted areas and it.
export type EditorFloorplan = Floorplan<WallPayload, AreaPayload>;

/**
 * Build the package model from the persisted floorplan. Coordinates already
 * mirror the package Vec2, so walls/areas map 1:1. `epsilon` is the welding
 * tolerance in mm: 1 keeps the topology exact — the editor does its own
 * (larger) vertex snapping before calling package commands.
 */
export function toPackageFloorplan(persisted: PlanFloorplan, epsilon = 1): EditorFloorplan {
  return Floorplan.fromJSON<WallPayload, AreaPayload>(
    { version: 1, walls: persisted.walls, rooms: persisted.areas },
    { epsilon },
  );
}

/** Serialize back to the persisted shape, keeping the non-wall objects. */
export function fromPackageFloorplan(fp: EditorFloorplan, objects: PlanObject[]): PlanFloorplan {
  const json = fp.toJSON();
  return { version: 1, walls: json.walls, areas: json.rooms, objects };
}

/** Floor material catalog (#330): id + fill color; labels come from i18n. */
export const FLOOR_MATERIALS: { id: string; color: string }[] = [
  { id: "parquet", color: "#c8a97e" },
  { id: "concrete", color: "#9ca3af" },
  { id: "stageBlack", color: "#374151" },
];

export function floorMaterialColor(id: string | undefined): string | null {
  return FLOOR_MATERIALS.find((m) => m.id === id)?.color ?? null;
}

/** Create a seat object centered at `center` (editor "place seat" tool). */
export function makeSeatObject(id: string, center: Vec2): PlanObject {
  return {
    id,
    kind: "seat",
    xMm: Math.round(center.x - ARMCHAIR_SIZE_MM.width / 2),
    yMm: Math.round(center.y - ARMCHAIR_SIZE_MM.height / 2),
    widthMm: ARMCHAIR_SIZE_MM.width,
    heightMm: ARMCHAIR_SIZE_MM.height,
  };
}

/** Midpoint of a wall — used by the editor's Split command. */
export function wallMidpoint(wall: Wall<WallPayload>): Vec2 {
  return { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
}

/**
 * Endpoint `b` of a wall stretched/shrunk to `lengthMm` along its current
 * direction, keeping `a` fixed (#339): the target point for the editor's
 * wall-length input. Degenerate walls return `b` unchanged.
 */
export function wallEndpointAtLength(wall: { a: Vec2; b: Vec2 }, lengthMm: number): Vec2 {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return { x: wall.b.x, y: wall.b.y };
  const f = lengthMm / len;
  return { x: Math.round(wall.a.x + dx * f), y: Math.round(wall.a.y + dy * f) };
}

/** Topmost derived area containing `p`, or null (areas don't overlap). */
export function areaAtPoint(fp: EditorFloorplan, p: Vec2): Room<AreaPayload> | null {
  const areas = fp.getRooms();
  for (let i = areas.length - 1; i >= 0; i--) {
    if (pointInPolygon(p, areas[i].polygon, 1)) return areas[i];
  }
  return null;
}

/** Nearest wall endpoint within `tolerance` mm, or null (editor vertex snap). */
export function vertexNear(fp: EditorFloorplan, p: Vec2, tolerance: number): Vec2 | null {
  let best: Vec2 | null = null;
  let bestDist = tolerance;
  for (const wall of fp.getWalls()) {
    for (const pt of [wall.a, wall.b]) {
      const d = dist(pt, p);
      if (d <= bestDist) {
        best = pt;
        bestDist = d;
      }
    }
  }
  return best;
}

interface EditorSnapshot {
  json: FloorplanJSON<WallPayload, AreaPayload>;
  objects: PlanObject[];
  openings: StageOpening[];
  zones: StageZone[];
}

/**
 * Undo/redo for the floorplan editor (#330). Unlike the package
 * FloorplanHistory, snapshots also cover the non-wall objects, the wall
 * openings and the stage zones (#352), which live outside the package model.
 * Call `record()` after each committed mutation.
 */
export class FloorplanEditorHistory {
  private past: EditorSnapshot[] = [];
  private future: EditorSnapshot[] = [];
  private present: EditorSnapshot;

  constructor(
    private readonly fp: EditorFloorplan,
    private readonly getObjects: () => PlanObject[],
    private readonly setObjects: (objects: PlanObject[]) => void,
    private readonly getOpenings: () => StageOpening[] = () => [],
    private readonly setOpenings: (openings: StageOpening[]) => void = () => {},
    private readonly getZones: () => StageZone[] = () => [],
    private readonly setZones: (zones: StageZone[]) => void = () => {},
    private readonly limit = 100,
  ) {
    this.present = this.snapshot();
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  private snapshot(): EditorSnapshot {
    return {
      json: this.fp.snapshot(),
      objects: this.getObjects().map((o) => ({ ...o })),
      openings: this.getOpenings().map((o) => ({ ...o })),
      zones: this.getZones().map((z) => ({
        ...z,
        rect: { ...z.rect },
        points: z.points?.map((p) => ({ ...p })),
      })),
    };
  }

  private restore(snapshot: EditorSnapshot): void {
    this.fp.restore(snapshot.json);
    this.setObjects(snapshot.objects.map((o) => ({ ...o })));
    this.setOpenings(snapshot.openings.map((o) => ({ ...o })));
    this.setZones(
      snapshot.zones.map((z) => ({
        ...z,
        rect: { ...z.rect },
        points: z.points?.map((p) => ({ ...p })),
      })),
    );
  }

  record(): void {
    this.past.push(this.present);
    if (this.past.length > this.limit) {
      this.past.splice(0, this.past.length - this.limit);
    }
    this.present = this.snapshot();
    this.future = [];
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.present);
    this.present = previous;
    this.restore(previous);
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.present);
    this.present = next;
    this.restore(next);
    return true;
  }
}
