import type { StagePlanState } from "./blocking.models.ts";

/** Derived, filterable attributes of a library plan, computed from its state (#307). */
export interface PlanStateSummary {
  widthMm: number;
  heightMm: number;
  seatCount: number;
}

/**
 * Pure: summarize a stage-plan state for the library list — stage dimensions
 * and the number of seats (background elements with `seat` semantics).
 */
export function summarizePlanState(state: StagePlanState): PlanStateSummary {
  const elements = state.plan.background.elements;
  return {
    widthMm: state.plan.dimensionsMm.width,
    heightMm: state.plan.dimensionsMm.height,
    seatCount: elements.filter((el) => el.semantics.type === "seat").length,
  };
}
