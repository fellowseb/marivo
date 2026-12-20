import type { StagePlanState } from "./blocking.models.ts";

/** Derived, filterable attributes of a library plan, computed from its state (#307). */
export interface PlanStateSummary {
  widthMm: number;
  heightMm: number;
  seatCount: number;
}

/**
 * Pure: summarize a stage-plan state for the library list — stage dimensions
 * and the number of seats (floorplan objects of kind `seat`, #330).
 */
export function summarizePlanState(state: StagePlanState): PlanStateSummary {
  return {
    widthMm: state.plan.dimensionsMm.width,
    heightMm: state.plan.dimensionsMm.height,
    seatCount: state.plan.floorplan.objects.filter((o) => o.kind === "seat").length,
  };
}
