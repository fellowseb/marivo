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
export type BackgroundElement = StagePlanState["plan"]["background"]["elements"][number];
export type PlanDimensionsMm = StagePlanState["plan"]["dimensionsMm"];

export type StageElementKind = StageElement["kind"];
export type StageElementLayer = StageElement["layer"];
