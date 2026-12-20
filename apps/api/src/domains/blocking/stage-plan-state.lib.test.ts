import { describe, it, expect } from "vitest";
import { parseStoredStagePlanState } from "./stage-plan-state.lib.ts";
import { DEFAULT_STAGE_DIMENSIONS_MM } from "./blocking.models.ts";

const v2State = {
  schemaVersion: 2,
  plan: {
    name: "Blocking",
    dimensionsMm: { width: 7000, height: 7000 },
    floorplan: {
      version: 1,
      walls: [
        {
          id: "w1",
          a: { x: 0, y: 50 },
          b: { x: 7000, y: 50 },
          thickness: 100,
          data: { semantics: { type: "wall" } },
        },
      ],
      rooms: [{ id: "r1", wallIds: ["w1"], data: { floorMaterial: "parquet" } }],
      objects: [
        {
          id: "s1",
          kind: "seat",
          label: "Armchair A1",
          xMm: 100,
          yMm: 100,
          widthMm: 600,
          heightMm: 450,
          rotationDeg: 15,
          row: "A",
          visualId: "prop-armchair",
          color: "#b91c1c",
        },
      ],
    },
  },
  elements: [],
};

describe("parseStoredStagePlanState (#330)", () => {
  it("parses a valid v2 state, including wall/room payloads and objects", () => {
    const state = parseStoredStagePlanState(v2State, "Blocking");
    expect(state.schemaVersion).toBe(2);
    expect(state.plan.floorplan.walls[0].data).toEqual({ semantics: { type: "wall" } });
    expect(state.plan.floorplan.rooms[0].data).toEqual({ floorMaterial: "parquet" });
    expect(state.plan.floorplan.objects).toHaveLength(1);
    expect(state.plan.floorplan.objects[0]).toMatchObject({
      label: "Armchair A1",
      rotationDeg: 15,
      row: "A",
      visualId: "prop-armchair",
      color: "#b91c1c",
    });
  });

  it("parses a jsonb raw string", () => {
    const state = parseStoredStagePlanState(JSON.stringify(v2State), "Blocking");
    expect(state.plan.floorplan.walls).toHaveLength(1);
  });

  it("serves a fresh empty v2 plan for legacy (pre-v2) rows", () => {
    const legacy = {
      schemaVersion: 1,
      plan: {
        name: "Old plan",
        dimensionsMm: { width: 12000, height: 8000 },
        background: { locked: true, elements: [{ id: "bg-wall" }] },
      },
      elements: [{ id: "c1" }],
    };
    const state = parseStoredStagePlanState(legacy, "Old plan");
    expect(state.schemaVersion).toBe(2);
    expect(state.plan.name).toBe("Old plan");
    expect(state.plan.dimensionsMm).toEqual(DEFAULT_STAGE_DIMENSIONS_MM);
    expect(state.plan.floorplan).toEqual({ version: 1, walls: [], rooms: [], objects: [] });
    expect(state.elements).toEqual([]);
  });

  it("raises on a corrupt v2 row", () => {
    const corrupt = {
      ...v2State,
      plan: { ...v2State.plan, floorplan: { version: 1, walls: "nope" } },
    };
    expect(() => parseStoredStagePlanState(corrupt, "Blocking")).toThrow(/invalid/);
  });
});
