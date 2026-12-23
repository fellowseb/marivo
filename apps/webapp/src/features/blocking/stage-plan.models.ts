import type { AppRouterOutput } from "@marivo/api";

/**
 * Webapp-side view of the persisted stage-plan model (#208). Types are
 * inferred from the API router output so the webapp never re-declares the
 * zod schema. All lengths are integer millimeters, origin = stage top-left,
 * y down.
 */
export type StagePlan = AppRouterOutput["blocking"]["getStagePlan"]["plan"];
export type StagePlanState = StagePlan["state"];
export type StageElement = StagePlanState["elements"][number];
export type ElementConfiguration = NonNullable<StageElement["configurations"]>[number];
export type StageGroup = NonNullable<StagePlanState["groups"]>[number];
/** Stage zone (#352) — directorial overlay rectangle on the mm stage model */
export type StageZone = NonNullable<StagePlanState["zones"]>[number];
/** Center-line wall of the persisted floorplan (#330) */
export type FloorplanWall = StagePlanState["plan"]["floorplan"]["walls"][number];
/** Derived area of the persisted floorplan (#330, renamed #356) — polygon recomputed client-side */
export type FloorplanArea = StagePlanState["plan"]["floorplan"]["areas"][number];
/** Non-wall plan item (audience seating) (#330) */
export type PlanObject = StagePlanState["plan"]["floorplan"]["objects"][number];
export type StageOpening = NonNullable<StagePlanState["openings"]>[number];
export type PlanFloorplan = StagePlanState["plan"]["floorplan"];
export type PlanDimensionsMm = StagePlanState["plan"]["dimensionsMm"];

export type StageElementKind = StageElement["kind"];
export type StageElementLayer = StageElement["layer"];
