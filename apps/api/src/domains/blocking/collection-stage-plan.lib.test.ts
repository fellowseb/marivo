import { describe, it, expect } from "vitest";
import { summarizePlanState } from "./collection-stage-plan.lib.ts";
import type { FloorplanWall, PlanObject, StagePlanState } from "./blocking.models.ts";

function stateWith(
  width: number,
  height: number,
  objects: PlanObject[],
  walls: FloorplanWall[] = [],
): StagePlanState {
  return {
    schemaVersion: 2,
    plan: {
      name: "p",
      dimensionsMm: { width, height },
      floorplan: { version: 1, walls, rooms: [], objects },
      collectionStagePlanId: null,
    },
    elements: [],
    groups: [],
    tracks: [],
  };
}

describe("summarizePlanState (#307)", () => {
  it("derives dimensions and counts seat objects (walls are not seats)", () => {
    const state = stateWith(
      12000,
      8000,
      [
        { id: "s1", kind: "seat", xMm: 100, yMm: 100, widthMm: 400, heightMm: 400, row: "A" },
        { id: "s2", kind: "seat", xMm: 600, yMm: 100, widthMm: 400, heightMm: 400 },
      ],
      [
        {
          id: "w1",
          a: { x: 0, y: 100 },
          b: { x: 12000, y: 100 },
          thickness: 200,
          data: { semantics: { type: "wall" } },
        },
      ],
    );
    expect(summarizePlanState(state)).toEqual({ widthMm: 12000, heightMm: 8000, seatCount: 2 });
  });

  it("returns zero seats when there are no objects", () => {
    expect(summarizePlanState(stateWith(7000, 7000, []))).toEqual({
      widthMm: 7000,
      heightMm: 7000,
      seatCount: 0,
    });
  });
});
