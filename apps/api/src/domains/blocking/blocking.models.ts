import z from "zod";

/**
 * Persisted model for a blocking stage plan (floor plan), as agreed on #208.
 * All lengths are integer millimeters; origin = stage top-left, y down.
 */

/** integer millimeters, non-negative (stage origin is top-left) */
const mmInt = z.number().int().nonnegative();

export const PtMmSchema = z.object({
  xMm: mmInt,
  yMm: mmInt,
});

export const StageSemanticsSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("wall") }),
  z.object({ type: z.literal("curtain"), open: z.boolean().optional() }),
  z.object({ type: z.literal("stairs"), steps: z.number().int().positive().optional() }),
  z.object({ type: z.literal("seat"), row: z.string().optional() }),
  z.object({ type: z.literal("generic") }),
]);

export const GeometrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("rect"),
    xMm: mmInt,
    yMm: mmInt,
    widthMm: mmInt,
    heightMm: mmInt,
  }),
  z.object({ kind: z.literal("path"), points: z.array(PtMmSchema) }),
  z.object({
    kind: z.literal("image"),
    srcUri: z.string().min(1),
    xMm: mmInt,
    yMm: mmInt,
    widthMm: mmInt,
    heightMm: mmInt,
  }),
]);

/**
 * Floorplan coordinates mirror @marivo/floorplan `Vec2` exactly ({ x, y })
 * so a FloorplanJSON maps 1:1 onto the persisted walls/areas (#330, #356).
 * Integer millimeters; negative values are allowed because topology edits
 * can transiently push geometry outside the stage bounds (renderers clip).
 */
const coordinateSchema = z.number().int();
export const Vec2Schema = z.object({ x: coordinateSchema, y: coordinateSchema });

const styleSchema = z.record(z.string(), z.unknown());

/** Marivo semantics carried by a wall payload (#330): door/window/... plus render hints. */
export const WallDataSchema = z.object({
  semantics: StageSemanticsSchema.optional(),
  style: styleSchema.optional(),
});

export const FloorplanWallSchema = z.object({
  id: z.string().min(1),
  a: Vec2Schema,
  b: Vec2Schema,
  thickness: z.number().int().positive(),
  /** kept for 3D extrusion (#330 / ISOMETRIC_3D_PLAN) */
  height: z.number().int().positive().optional(),
  data: WallDataSchema.optional(),
});

/** Marivo semantics carried by an area payload (#356). */
export const AreaDataSchema = z.object({
  name: z.string().max(100).optional(),
  floorMaterial: z.string().max(50).optional(),
  style: styleSchema.optional(),
  /** #356: area flagged as the stage (purple outline + front edge marker) */
  isStage: z.boolean().optional(),
  /** #356: boundary wall id marking the front edge (audience side) of a stage area */
  frontWallId: z.string().min(1).optional(),
});

export const FloorplanAreaSchema = z.object({
  id: z.string().min(1),
  wallIds: z.array(z.string().min(1)),
  data: AreaDataSchema.optional(),
});

/**
 * Non-wall plan items (#330): audience seating and similar furniture, which
 * cannot be center-line walls. Prop-shaped on purpose (same fields as stage
 * props) so rendering/editing code treats all furniture uniformly — but these
 * live in the floorplan definition, not in the project's blocking elements:
 * they travel with library plans and never get movement tracks. `row` labels
 * a seat row; `visualId` references a catalog visual (rendered like a prop in
 * the #330 editor, armchair glyph as fallback).
 */
export const PlanObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["seat"]),
  label: z.string().max(100).optional(),
  xMm: mmInt,
  yMm: mmInt,
  widthMm: mmInt,
  heightMm: mmInt,
  rotationDeg: z.number().optional(),
  row: z.string().optional(),
  visualId: z.string().min(1).optional(),
  color: z.string().optional(),
});

/**
 * Persisted floorplan (#330, renamed #356): center-line walls + derived
 * areas, mirroring @marivo/floorplan FloorplanJSON, plus non-wall objects.
 * Areas carry no geometry — their polygons are derived from the walls
 * client-side.
 */
export const FloorplanSchema = z.object({
  version: z.literal(1),
  walls: z.array(FloorplanWallSchema),
  areas: z.array(FloorplanAreaSchema),
  objects: z.array(PlanObjectSchema),
});

/**
 * A named variant of a stage element (#238): a prop variant (e.g. "TABLE
 * DÉPLIÉE" 3000x1000mm vs "TABLE REPLIÉE" 1000x1000mm) or a character costume.
 * `visualId` references the webapp-side 2D visual library. Optional on
 * elements so stage plans persisted before #238 still parse.
 */
export const ElementConfigurationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(100),
  description: z.string().max(2000).optional(),
  /** library visual id, e.g. "prop-table" or "character-hat" */
  visualId: z.string().min(1),
  color: z.string().optional(),
  widthMm: mmInt,
  heightMm: mmInt,
  /**
   * Data-driven visual parameters of the catalog item (#247), keyed by the
   * item's parameter key (e.g. "fabric", "border", "shade", "pot"). Optional
   * so configurations persisted before #247 still parse.
   */
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export const StageElementSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["character", "prop"]),
  /** script character id for characters, prop type for props */
  refId: z.string().optional(),
  label: z.string(),
  /** scene-graph parent; local transform when set (see #208 grouping model) */
  parentId: z.string().nullable().optional(),
  xMm: mmInt,
  yMm: mmInt,
  rotationDeg: z.number().optional(),
  widthMm: mmInt.optional(),
  heightMm: mmInt.optional(),
  color: z.string().optional(),
  locked: z.boolean().optional(),
  layer: z.enum(["background", "props", "characters"]),
  semantics: StageSemanticsSchema.optional(),
  geometry: GeometrySchema.optional(),
  style: styleSchema.optional(),
  /** element variants/costumes (#238); the active one drives 2D dims/color */
  configurations: z.array(ElementConfigurationSchema).optional(),
  activeConfigurationId: z.string().optional(),
  /** false = the element is in the list but not placed on the 2D stage (#238) */
  onStage: z.boolean().optional(),
});

export const StageGroupSchema = z.object({
  id: z.string().min(1),
  elementIds: z.array(z.string().min(1)),
});

/** A 2D pose of a stage element (position + orientation). */
export const PoseSchema = z.object({
  xMm: mmInt,
  yMm: mmInt,
  rotationDeg: z.number(),
});

/**
 * Timeline cue (#249): a segment on a track. Time unit is the millisecond.
 * `data` carries kind-specific payloads (e.g. movement from/to poses).
 */
export const CueSchema = z.object({
  id: z.string().min(1),
  trackId: z.string().min(1),
  startMs: mmInt,
  durationMs: mmInt,
  kind: z.enum(["lineAudio", "movement"]),
  data: z.record(z.string(), z.unknown()).optional(),
  editable: z.boolean(),
});

/**
 * Timeline track (#249): one per subject (character for line audio, stage
 * element for movements) within a group ("lines" / "movements").
 */
export const TrackSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["lineAudio", "movement"]),
  subjectId: z.string().min(1),
  label: z.string(),
  color: z.string(),
  cues: z.array(CueSchema),
});

/**
 * An opening (door/window) cut into a wall (#330). Separate scene object
 * rather than a wall semantic: placed on a wall, draggable along walls.
 * `offsetMm` is the opening CENTER along the host wall center-line, measured
 * from wall.a; `widthMm` is the opening width along the wall.
 */
export const OpeningSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["door", "window"]),
  /** host wall id (plan.floorplan.walls[].id) */
  wallId: z.string().min(1),
  offsetMm: mmInt,
  widthMm: z.number().int().positive(),
});

/**
 * A stage zone (#352): a directorial overlay rectangle on the mm-precise
 * stage model — 9-grid template cell, functional zone or custom named zone.
 * The mm pose stays the source of truth; the zone is a derived label and an
 * input shortcut. `rect` uses the plan coordinate system (origin = stage
 * top-left, y down, integer mm).
 */
export const StageZoneSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(100),
  /** EN shorthand ("DSL"); optional on custom zones */
  shorthand: z.string().max(20).optional(),
  /** French name ("avant-scène cour"); falls back to `name` when absent */
  frName: z.string().max(100).optional(),
  /** compact FR code ("A-CO") */
  code: z.string().max(20).optional(),
  /** numbered zone 1–9 (grid template only) */
  number: z.number().int().positive().optional(),
  kind: z.enum(["grid", "functional", "custom"]),
  rect: z.object({
    xMm: mmInt,
    yMm: mmInt,
    widthMm: z.number().int().positive(),
    heightMm: z.number().int().positive(),
  }),
  /**
   * Outline polygon in plan mm (#356): set on 9-grid cells clipped to a
   * stage area, so the painted cell excludes the parts overflowing the
   * area. When present, `rect` is the polygon's bounding box and
   * rendering / hit-testing / label anchoring use the polygon.
   */
  points: z.array(PtMmSchema).min(3).optional(),
  color: z.string().optional(),
});

export const StagePlanStateSchema = z.object({
  schemaVersion: z.literal(2),
  plan: z.object({
    /** provenance only; the resolved floorplan is inlined (copy-on-write).
     *  References collection_stage_plans.id (#230) */
    collectionStagePlanId: z.number().int().positive().nullable().optional(),
    name: z.string().max(100),
    dimensionsMm: z.object({ width: mmInt, height: mmInt }),
    /** topology-based floorplan (#330); replaces the v1 background elements */
    floorplan: FloorplanSchema,
  }),
  /** base/initial placements — what the stage shows at t=0 */
  elements: z.array(StageElementSchema),
  /** persisted only when referenced by a cue */
  groups: z.array(StageGroupSchema).optional(),
  /**
   * Timeline tracks with their cues (#249). Optional so stage plans persisted
   * before #249 still parse. Only user-created (movement) tracks are stored;
   * line-audio tracks are derived from the script.
   */
  tracks: z.array(TrackSchema).optional(),
  /**
   * Openings (doors/windows) cut into walls (#330). Optional so stage plans
   * persisted before openings still parse.
   */
  openings: z.array(OpeningSchema).optional(),
  /**
   * Per-line timing overrides for derived line-audio cues (#211 amendment):
   * `timingSource: "wpm"` cues are derived from the word count; `"manual"`
   * cues use the stored integer-ms `startMs`/`durationMs` and are editable.
   * Keyed by script line id. Optional so older plans still parse.
   */
  lineTimings: z
    .record(
      z.string(),
      z.object({
        timingSource: z.enum(["wpm", "manual"]),
        startMs: mmInt.optional(),
        durationMs: mmInt.optional(),
      }),
    )
    .optional(),
  /**
   * Stage zones (#352): directorial overlays on the mm-precise stage model
   * (9-grid template cells, functional zones, custom named rectangles).
   * Optional so stage plans persisted before #352 still parse.
   */
  zones: z.array(StageZoneSchema).optional(),
});

export type PtMm = z.infer<typeof PtMmSchema>;
export type StageSemantics = z.infer<typeof StageSemanticsSchema>;
export type Geometry = z.infer<typeof GeometrySchema>;
export type WallData = z.infer<typeof WallDataSchema>;
export type FloorplanWall = z.infer<typeof FloorplanWallSchema>;
export type AreaData = z.infer<typeof AreaDataSchema>;
export type FloorplanArea = z.infer<typeof FloorplanAreaSchema>;
export type PlanObject = z.infer<typeof PlanObjectSchema>;
export type Floorplan = z.infer<typeof FloorplanSchema>;
export type ElementConfiguration = z.infer<typeof ElementConfigurationSchema>;
export type StageElement = z.infer<typeof StageElementSchema>;
export type StageGroup = z.infer<typeof StageGroupSchema>;
export type StagePlanState = z.infer<typeof StagePlanStateSchema>;
export type Opening = z.infer<typeof OpeningSchema>;
export type StageZone = z.infer<typeof StageZoneSchema>;

export interface StagePlan {
  id: number;
  playId: number;
  name: string;
  state: StagePlanState;
  version: number;
  description: string | null;
  stageLabel: string | null;
  isActive: boolean;
  lastModifiedDate: Date;
  createdDate: Date;
}

export interface StagePlanSummary {
  id: number;
  name: string;
  version: number;
  description: string | null;
  stageLabel: string | null;
  isActive: boolean;
  lastModifiedDate: Date;
  createdDate: Date;
}

/** Stage library (#230): a floor-plan template in the server-side collection. */
export const STAGE_LAYOUT_TYPES = [
  "proscenium",
  "thrust",
  "arena",
  "blackbox",
  "traverse",
] as const;

export const CollectionStagePlanMetaSchema = z.object({
  name: z.string().min(1).max(200),
  isGeneric: z.boolean(),
  layoutType: z.enum(STAGE_LAYOUT_TYPES).nullish(),
  theatreName: z.string().max(200).nullish(),
  city: z.string().max(100).nullish(),
  country: z.string().max(100).nullish(),
});

export type CollectionStagePlanMeta = z.infer<typeof CollectionStagePlanMetaSchema>;

export interface CollectionStagePlan extends CollectionStagePlanMeta {
  id: number;
  state: StagePlanState;
  version: number;
  archived: boolean;
  createdBy: number | null;
  lastModifiedDate: Date;
  createdDate: Date;
  /** derived from state.plan (#307): stage width in mm */
  widthMm: number;
  /** derived from state.plan (#307): stage depth in mm */
  heightMm: number;
  /** derived from state.plan (#307): count of seat objects in the floorplan */
  seatCount: number;
}

export type CollectionStagePlanSummary = Omit<CollectionStagePlan, "state">;

/** Default stage size served for legacy (pre-#330) rows whose data is scrapped. */
export const DEFAULT_STAGE_DIMENSIONS_MM = { width: 7_000, height: 7_000 };

/**
 * Fresh empty v2 state (#330). Used as the fallback when a stored row holds
 * a legacy schemaVersion: that data is scrapped by design, and the play must
 * keep working so the plan can be rebuilt.
 */
export function emptyStagePlanState(name: string): StagePlanState {
  return {
    schemaVersion: 2,
    plan: {
      name,
      dimensionsMm: { ...DEFAULT_STAGE_DIMENSIONS_MM },
      floorplan: { version: 1, walls: [], areas: [], objects: [] },
    },
    elements: [],
  };
}
