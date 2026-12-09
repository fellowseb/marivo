import type { StagePlanState } from "./stage-plan.models";

/**
 * Floorplan swap logic (#307): build the project's stage-plan state with the
 * background/dimensions of a chosen library plan, rescaling the existing
 * elements and cue payloads from the old stage dimensions to the new ones.
 */

export interface FloorplanSwap {
  state: StagePlanState;
  /** elements that end up outside the new stage bounds after rescaling */
  outOfBoundsElementIds: string[];
}

/** Recursively rescale mm fields (xMm/widthMm by fx, yMm/heightMm by fy). */
export function rescaleMmFields(value: unknown, fx: number, fy: number): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rescaleMmFields(item, fx, fy));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "number") {
        if (key === "xMm" || key === "widthMm") {
          out[key] = Math.round(v * fx);
          continue;
        }
        if (key === "yMm" || key === "heightMm") {
          out[key] = Math.round(v * fy);
          continue;
        }
      }
      out[key] = rescaleMmFields(v, fx, fy);
    }
    return out;
  }
  return value;
}

/**
 * Pure: build the new stage-plan state when the user picks `libraryId` from
 * the library. The library plan provides dimensions + background (copy-on-use,
 * provenance via `collectionStagePlanId`); the project keeps its plan name,
 * elements, groups and tracks, rescaled to the new stage dimensions.
 */
export function buildStateWithLibraryPlan(
  current: StagePlanState,
  libraryState: StagePlanState,
  libraryId: number,
): FloorplanSwap {
  const oldDims = current.plan.dimensionsMm;
  const newDims = libraryState.plan.dimensionsMm;
  const fx = newDims.width / oldDims.width;
  const fy = newDims.height / oldDims.height;

  const plan = {
    ...current.plan,
    dimensionsMm: { width: newDims.width, height: newDims.height },
    background: libraryState.plan.background,
    collectionStagePlanId: libraryId,
  };
  const state = {
    ...current,
    plan,
    elements: rescaleMmFields(current.elements, fx, fy),
    groups: current.groups ?? [],
    tracks: current.tracks
      ? (rescaleMmFields(current.tracks, fx, fy) as StagePlanState["tracks"])
      : current.tracks,
  } as StagePlanState;

  const outOfBoundsElementIds = (state.elements ?? [])
    .filter((el) => el.xMm < 0 || el.yMm < 0 || el.xMm > newDims.width || el.yMm > newDims.height)
    .map((el) => el.id);
  return { state, outOfBoundsElementIds };
}
