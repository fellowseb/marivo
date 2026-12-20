import { describe, it, expect } from "vitest";
import { buildStateWithLibraryPlan, rescaleMmFields } from "./blocking-floorplan.lib";
import type { StagePlanState } from "./stage-plan.models";

function makeState(width: number, height: number): StagePlanState {
  return {
    schemaVersion: 2,
    plan: {
      collectionStagePlanId: null,
      name: "My plan",
      dimensionsMm: { width, height },
      floorplan: {
        version: 1,
        walls: [
          {
            id: "wall-1",
            a: { x: 0, y: 100 },
            b: { x: width, y: 100 },
            thickness: 200,
            data: { semantics: { type: "wall" } },
          },
        ],
        rooms: [],
        objects: [],
      },
    },
    elements: [
      {
        id: "char-c1",
        kind: "character",
        label: "DORANTE",
        xMm: width / 2,
        yMm: height / 2,
        layer: "characters",
      },
    ],
    groups: [],
    tracks: [
      {
        id: "t1",
        kind: "movement",
        subjectId: "char-c1",
        label: "DORANTE",
        cues: [
          {
            id: "cue1",
            trackId: "t1",
            kind: "movement",
            startMs: 0,
            durationMs: 1000,
            data: {
              from: { xMm: width / 2, yMm: height / 2, rotationDeg: 0 },
              to: { xMm: width, yMm: height, rotationDeg: 90 },
            },
          },
        ],
      },
    ],
  } as unknown as StagePlanState;
}

describe("rescaleMmFields", () => {
  it("scales x/width by fx and y/height by fy, leaving other numbers alone", () => {
    expect(
      rescaleMmFields({ xMm: 100, yMm: 200, widthMm: 50, heightMm: 60, rotationDeg: 90 }, 2, 3),
    ).toEqual({ xMm: 200, yMm: 600, widthMm: 100, heightMm: 180, rotationDeg: 90 });
  });
});

describe("buildStateWithLibraryPlan (#307)", () => {
  it("swaps dimensions + floorplan, sets provenance, keeps the project name", () => {
    const current = makeState(10000, 8000);
    const library = makeState(20000, 8000);
    library.plan.name = "Théâtre du Soleil";
    library.plan.floorplan.objects.push({
      id: "seat-1",
      kind: "seat",
      xMm: 100,
      yMm: 7000,
      widthMm: 400,
      heightMm: 400,
      row: "A",
    });
    const { state, outOfBoundsElementIds } = buildStateWithLibraryPlan(current, library, 42);
    expect(state.plan.dimensionsMm).toEqual({ width: 20000, height: 8000 });
    expect(state.plan.collectionStagePlanId).toBe(42);
    expect(state.plan.name).toBe("My plan"); // project name kept
    expect(state.plan.floorplan.walls.map((w) => w.id)).toEqual(["wall-1"]);
    expect(state.plan.floorplan.objects.map((o) => o.id)).toEqual(["seat-1"]);
    // elements/tracks rescaled by fx=2, fy=1
    expect(state.elements[0].xMm).toBe(10000);
    expect(state.elements[0].yMm).toBe(4000);
    const cue = (state.tracks as NonNullable<StagePlanState["tracks"]>)[0].cues[0];
    expect((cue.data as { to: { xMm: number; yMm: number } }).to.xMm).toBe(20000);
    expect((cue.data as { to: { xMm: number; yMm: number } }).to.yMm).toBe(8000);
    expect(outOfBoundsElementIds).toEqual([]);
  });

  it("flags elements outside the new stage bounds (defensive: already-out elements stay flagged)", () => {
    const current = makeState(10000, 8000);
    const library = makeState(5000, 4000);
    // an element already beyond the old right edge (corrupt data) maps past the new edge
    (current.elements[0] as { xMm: number }).xMm = 10500;
    const { state, outOfBoundsElementIds } = buildStateWithLibraryPlan(current, library, 7);
    expect(state.elements[0].xMm).toBe(5250); // rescaled
    expect(outOfBoundsElementIds).toEqual(["char-c1"]); // 5250 > new width 5000
  });
});
