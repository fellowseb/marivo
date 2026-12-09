import { describe, it, expect } from "vitest";
import { summarizePlanState } from "./collection-stage-plan.lib.ts";
import type { StagePlanState } from "./blocking.models.ts";

function stateWith(
  width: number,
  height: number,
  elements: StagePlanState["plan"]["background"]["elements"],
): StagePlanState {
  return {
    schemaVersion: 1,
    plan: {
      name: "p",
      dimensionsMm: { width, height },
      background: { locked: true, elements },
      collectionStagePlanId: null,
    },
    elements: [],
    groups: [],
    tracks: [],
  } as unknown as StagePlanState;
}

describe("summarizePlanState (#307)", () => {
  it("derives dimensions and counts only seat-semantics elements", () => {
    const state = stateWith(12000, 8000, [
      {
        id: "w1",
        semantics: { type: "wall" },
        geometry: { kind: "rect", xMm: 0, yMm: 0, widthMm: 12000, heightMm: 200 },
      },
      {
        id: "s1",
        semantics: { type: "seat", row: "A" },
        geometry: { kind: "rect", xMm: 100, yMm: 100, widthMm: 400, heightMm: 400 },
      },
      {
        id: "s2",
        semantics: { type: "seat" },
        geometry: { kind: "rect", xMm: 600, yMm: 100, widthMm: 400, heightMm: 400 },
      },
      {
        id: "g1",
        semantics: { type: "generic" },
        geometry: { kind: "rect", xMm: 0, yMm: 0, widthMm: 10, heightMm: 10 },
      },
    ]);
    expect(summarizePlanState(state)).toEqual({ widthMm: 12000, heightMm: 8000, seatCount: 2 });
  });

  it("returns zero seats when there are no background elements", () => {
    expect(summarizePlanState(stateWith(7000, 7000, []))).toEqual({
      widthMm: 7000,
      heightMm: 7000,
      seatCount: 0,
    });
  });
});
