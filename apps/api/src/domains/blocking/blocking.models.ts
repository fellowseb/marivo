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
  z.object({
    type: z.literal("door"),
    side: z.enum(["stageLeft", "stageRight", "upstage", "downstage"]).optional(),
    swingDeg: z.number().optional(),
  }),
  z.object({ type: z.literal("window") }),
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

const styleSchema = z.record(z.string(), z.unknown());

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

export const BackgroundElementSchema = z.object({
  id: z.string().min(1),
  semantics: StageSemanticsSchema,
  geometry: GeometrySchema,
  style: styleSchema.optional(),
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

export const StagePlanStateSchema = z.object({
  schemaVersion: z.literal(1),
  plan: z.object({
    /** provenance only; the resolved background is inlined (copy-on-write).
     *  References collection_stage_plans.id (#230) */
    collectionStagePlanId: z.number().int().positive().nullable().optional(),
    name: z.string().max(100),
    dimensionsMm: z.object({ width: mmInt, height: mmInt }),
    background: z.object({
      locked: z.boolean(),
      elements: z.array(BackgroundElementSchema),
    }),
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
});

export type PtMm = z.infer<typeof PtMmSchema>;
export type StageSemantics = z.infer<typeof StageSemanticsSchema>;
export type Geometry = z.infer<typeof GeometrySchema>;
export type BackgroundElement = z.infer<typeof BackgroundElementSchema>;
export type ElementConfiguration = z.infer<typeof ElementConfigurationSchema>;
export type StageElement = z.infer<typeof StageElementSchema>;
export type StageGroup = z.infer<typeof StageGroupSchema>;
export type StagePlanState = z.infer<typeof StagePlanStateSchema>;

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
}

export type CollectionStagePlanSummary = Omit<CollectionStagePlan, "state"> & {
  /** derived from state.plan (#307): stage width in mm */
  widthMm: number;
  /** derived from state.plan (#307): stage depth in mm */
  heightMm: number;
  /** derived from state.plan (#307): count of `seat` background elements */
  seatCount: number;
};
