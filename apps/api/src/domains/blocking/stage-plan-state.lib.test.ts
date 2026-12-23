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
      areas: [{ id: "r1", wallIds: ["w1"], data: { floorMaterial: "parquet" } }],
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
  it("parses a valid v2 state, including wall/area payloads and objects", () => {
    const state = parseStoredStagePlanState(v2State, "Blocking");
    expect(state.schemaVersion).toBe(2);
    expect(state.plan.floorplan.walls[0].data).toEqual({ semantics: { type: "wall" } });
    expect(state.plan.floorplan.areas[0].data).toEqual({ floorMaterial: "parquet" });
    expect(state.plan.floorplan.objects).toHaveLength(1);
    expect(state.plan.floorplan.objects[0]).toMatchObject({
      label: "Armchair A1",
      rotationDeg: 15,
      row: "A",
      visualId: "prop-armchair",
      color: "#b91c1c",
    });
  });

  it("migrates pre-#356 plans carrying floorplan.rooms to areas (#356)", () => {
    const legacy = JSON.parse(JSON.stringify(v2State));
    legacy.plan.floorplan.rooms = legacy.plan.floorplan.areas;
    delete legacy.plan.floorplan.areas;
    const state = parseStoredStagePlanState(legacy, "Blocking");
    expect(state.plan.floorplan.areas).toEqual([
      { id: "r1", wallIds: ["w1"], data: { floorMaterial: "parquet" } },
    ]);
    expect("rooms" in state.plan.floorplan).toBe(false);
  });

  it("migrates the roomSeparator wall role to separator (#356)", () => {
    const legacy = JSON.parse(JSON.stringify(v2State));
    legacy.plan.floorplan.walls[0].data = {
      semantics: { type: "generic" },
      style: { role: "roomSeparator" },
    };
    const state = parseStoredStagePlanState(legacy, "Blocking");
    expect(state.plan.floorplan.walls[0].data?.style?.role).toBe("separator");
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
    expect(state.plan.floorplan).toEqual({ version: 1, walls: [], areas: [], objects: [] });
    expect(state.elements).toEqual([]);
  });

  it("migrates a legacy door-typed wall into a plain wall + opening (#330)", () => {
    const legacy = {
      ...v2State,
      plan: {
        ...v2State.plan,
        floorplan: {
          ...v2State.plan.floorplan,
          walls: [
            {
              id: "w-door",
              a: { x: 0, y: 0 },
              b: { x: 0, y: 1250 },
              thickness: 100,
              data: { semantics: { type: "door" } },
            },
          ],
        },
      },
    };
    const state = parseStoredStagePlanState(legacy, "Blocking");
    // the wall is served as a plain wall...
    expect(state.plan.floorplan.walls[0].data?.semantics).toEqual({ type: "wall" });
    // ...and the door survives as an opening centered on the wall
    expect(state.openings).toEqual([
      {
        id: "opening-legacy-w-door",
        kind: "door",
        wallId: "w-door",
        offsetMm: 625,
        widthMm: 900,
      },
    ]);
  });

  it("clamps the migrated opening width to short walls and keeps existing openings (#330)", () => {
    const legacy = {
      ...v2State,
      openings: [
        { id: "opening-legacy-w-win", kind: "window", wallId: "w-win", offsetMm: 0, widthMm: 1 },
      ],
      plan: {
        ...v2State.plan,
        floorplan: {
          ...v2State.plan.floorplan,
          walls: [
            {
              id: "w-win",
              a: { x: 0, y: 0 },
              b: { x: 500, y: 0 },
              thickness: 100,
              data: { semantics: { type: "window" } },
            },
          ],
        },
      },
    };
    const state = parseStoredStagePlanState(legacy, "Blocking");
    expect(state.plan.floorplan.walls[0].data?.semantics).toEqual({ type: "wall" });
    // no duplicate: the existing opening with the deterministic id wins
    expect(state.openings).toHaveLength(1);
    expect(state.openings![0].id).toBe("opening-legacy-w-win");
  });

  it("serves an unknown semantic type as a generic wall without an opening (#330)", () => {
    const legacy = {
      ...v2State,
      plan: {
        ...v2State.plan,
        floorplan: {
          ...v2State.plan.floorplan,
          walls: [
            {
              id: "w-arch",
              a: { x: 0, y: 0 },
              b: { x: 1000, y: 0 },
              thickness: 100,
              data: { semantics: { type: "arch" } },
            },
          ],
        },
      },
    };
    const state = parseStoredStagePlanState(legacy, "Blocking");
    expect(state.plan.floorplan.walls[0].data?.semantics).toEqual({ type: "generic" });
    expect(state.openings ?? []).toHaveLength(0);
  });

  it("raises on a corrupt v2 row", () => {
    const corrupt = {
      ...v2State,
      plan: { ...v2State.plan, floorplan: { version: 1, walls: "nope" } },
    };
    expect(() => parseStoredStagePlanState(corrupt, "Blocking")).toThrow(/invalid/);
  });
});
