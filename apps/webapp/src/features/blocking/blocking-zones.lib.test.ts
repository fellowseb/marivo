import { describe, expect, it } from "vitest";
import {
  detectStageFront,
  generateGridZones,
  stageRectMm,
  zoneAtPoint,
  zoneLabel,
  type StageZone,
} from "./blocking-zones.lib";
import { createDefaultFloorplan, DEFAULT_PLAN_DIMENSIONS_MM } from "./stage-state.lib";
import type { PlanDimensionsMm, PlanFloorplan } from "./stage-plan.models";

const DIMS: PlanDimensionsMm = { width: 7000, height: 7000 };
/** Default-like plan: audience strip of 2000mm at the front (high y), stageFront line at y=5000. */
const FRONT_BOTTOM = { edge: "bottom", offsetMm: 5000 } as const;

const customZone = (overrides: Partial<StageZone> = {}): StageZone => ({
  id: "custom-1",
  name: "Balcony",
  kind: "custom",
  rect: { xMm: 0, yMm: 0, widthMm: 1000, heightMm: 1000 },
  ...overrides,
});

describe("detectStageFront (#352)", () => {
  it("detects the default floorplan: audience at the bottom, line at y=5000", () => {
    const floorplan = createDefaultFloorplan(DEFAULT_PLAN_DIMENSIONS_MM);
    expect(detectStageFront(floorplan, DIMS)).toEqual({ edge: "bottom", offsetMm: 5000 });
  });

  it("returns null when no wall carries the stageFront role", () => {
    const floorplan = createDefaultFloorplan(DEFAULT_PLAN_DIMENSIONS_MM);
    floorplan.walls = floorplan.walls.filter((w) => w.data?.style?.role !== "stageFront");
    expect(detectStageFront(floorplan, DIMS)).toBeNull();
  });

  it("uses the nearer-edge heuristic when there are no seats", () => {
    const floorplan: PlanFloorplan = {
      version: 1,
      walls: [
        {
          id: "sf",
          a: { x: 0, y: 2000 },
          b: { x: 7000, y: 2000 },
          thickness: 100,
          data: { style: { role: "stageFront" } },
        },
      ],
      rooms: [],
      objects: [],
    };
    // line at y=2000, closer to the top edge -> audience on top
    expect(detectStageFront(floorplan, DIMS)).toEqual({ edge: "top", offsetMm: 2000 });
  });

  it("detects a vertical stageFront line (left/right edges)", () => {
    const floorplan: PlanFloorplan = {
      version: 1,
      walls: [
        {
          id: "sf",
          a: { x: 2000, y: 0 },
          b: { x: 2000, y: 7000 },
          thickness: 100,
          data: { style: { role: "stageFront" } },
        },
      ],
      rooms: [],
      objects: [],
    };
    expect(detectStageFront(floorplan, DIMS)).toEqual({ edge: "left", offsetMm: 2000 });
  });

  it("lets the seats override the nearer-edge heuristic", () => {
    const floorplan = createDefaultFloorplan(DEFAULT_PLAN_DIMENSIONS_MM);
    // line at y=5000 (heuristic: bottom) but all seats upstage of it -> audience on top
    floorplan.objects = floorplan.objects.map((o) => ({ ...o, yMm: 1000 }));
    expect(detectStageFront(floorplan, DIMS)?.edge).toBe("top");
  });
});

describe("stageRectMm (#352)", () => {
  it("clips the plan to the stage side of the stageFront line (audience strip excluded)", () => {
    expect(stageRectMm(DIMS, FRONT_BOTTOM)).toEqual({
      xMm: 0,
      yMm: 0,
      widthMm: 7000,
      heightMm: 5000,
    });
    expect(stageRectMm(DIMS, { edge: "top", offsetMm: 2000 })).toEqual({
      xMm: 0,
      yMm: 2000,
      widthMm: 7000,
      heightMm: 5000,
    });
    expect(stageRectMm(DIMS, { edge: "left", offsetMm: 2000 })).toEqual({
      xMm: 2000,
      yMm: 0,
      widthMm: 5000,
      heightMm: 7000,
    });
    expect(stageRectMm(DIMS, { edge: "right", offsetMm: 5000 })).toEqual({
      xMm: 0,
      yMm: 0,
      widthMm: 5000,
      heightMm: 7000,
    });
  });
});

describe("generateGridZones (#352)", () => {
  const zones = generateGridZones(DIMS, FRONT_BOTTOM);
  const byShorthand = (s: string) => zones.find((z) => z.shorthand === s)!;

  it("generates 9 grid cells with the annex labels", () => {
    expect(zones).toHaveLength(9);
    expect(zones.map((z) => z.shorthand).sort()).toEqual(
      ["C", "DSL", "DSC", "DSR", "SL", "SR", "USL", "USC", "USR"].sort(),
    );
    expect(zones.every((z) => z.kind === "grid")).toBe(true);
    const dsl = byShorthand("DSL");
    expect(dsl).toMatchObject({
      id: "grid-dsl",
      name: "Downstage left",
      frName: "avant-scène cour",
      code: "A-CO",
      number: 1,
    });
    expect(byShorthand("USR")).toMatchObject({ frName: "fond jardin", code: "F-JA", number: 9 });
    expect(byShorthand("C")).toMatchObject({ frName: "milieu centre", code: "M-CE", number: 5 });
  });

  it("covers the stage rectangle only (not the audience strip), as a gapless partition", () => {
    const stage = stageRectMm(DIMS, FRONT_BOTTOM);
    const area = zones.reduce((s, z) => s + z.rect.widthMm * z.rect.heightMm, 0);
    expect(area).toBe(stage.widthMm * stage.heightMm);
    for (const z of zones) {
      expect(z.rect.yMm + z.rect.heightMm).toBeLessThanOrEqual(5000);
    }
    // pairwise non-overlap
    for (let i = 0; i < zones.length; i++) {
      for (let j = i + 1; j < zones.length; j++) {
        const a = zones[i].rect;
        const b = zones[j].rect;
        const overlap =
          a.xMm < b.xMm + b.widthMm &&
          b.xMm < a.xMm + a.widthMm &&
          a.yMm < b.yMm + b.heightMm &&
          b.yMm < a.yMm + a.heightMm;
        expect(overlap).toBe(false);
      }
    }
  });

  it("places DSL bottom-RIGHT with the audience at the bottom (page-inversion rule)", () => {
    // boundaries: x = 0, 2333, 4667, 7000 ; y = 0, 1667, 3333, 5000
    expect(byShorthand("DSL").rect).toEqual({
      xMm: 4667,
      yMm: 3333,
      widthMm: 2333,
      heightMm: 1667,
    });
    expect(byShorthand("USR").rect).toEqual({ xMm: 0, yMm: 0, widthMm: 2333, heightMm: 1667 });
    expect(byShorthand("C").rect).toEqual({ xMm: 2333, yMm: 1667, widthMm: 2334, heightMm: 1666 });
  });

  it("flips the grid correctly for the other three audience edges", () => {
    // audience on top: DSL = top-LEFT of the stage rect (stage starts at y=2000)
    const top = generateGridZones(DIMS, { edge: "top", offsetMm: 2000 });
    const dslTop = top.find((z) => z.shorthand === "DSL")!;
    expect(dslTop.rect.xMm).toBe(0);
    expect(dslTop.rect.yMm).toBe(2000);

    // audience on the left: DSL = bottom-LEFT (stage starts at x=2000)
    const left = generateGridZones(DIMS, { edge: "left", offsetMm: 2000 });
    const dslLeft = left.find((z) => z.shorthand === "DSL")!;
    expect(dslLeft.rect.xMm).toBe(2000);
    expect(dslLeft.rect.yMm).toBe(4667);

    // audience on the right: DSL = top-RIGHT (stage ends at x=5000)
    const right = generateGridZones(DIMS, { edge: "right", offsetMm: 5000 });
    const dslRight = right.find((z) => z.shorthand === "DSL")!;
    expect(dslRight.rect.xMm).toBe(3333);
    expect(dslRight.rect.yMm).toBe(0);
  });
});

describe("zoneAtPoint (#352)", () => {
  const zones = generateGridZones(DIMS, FRONT_BOTTOM);

  it("maps a pose to its containing zone", () => {
    expect(zoneAtPoint(zones, 6000, 4000)?.shorthand).toBe("DSL");
    expect(zoneAtPoint(zones, 100, 100)?.shorthand).toBe("USR");
    expect(zoneAtPoint(zones, 3500, 2500)?.shorthand).toBe("C");
  });

  it("returns null outside every zone (audience strip)", () => {
    expect(zoneAtPoint(zones, 3500, 6000)).toBeNull();
  });

  it("treats shared edges as half-open (no double membership)", () => {
    // x=2333 is the jardin/centre boundary: belongs to the centre column
    expect(zoneAtPoint(zones, 2333, 2000)?.shorthand).toBe("C");
    expect(zoneAtPoint(zones, 2332, 2000)?.shorthand).toBe("SR");
  });

  it("resolves overlaps: named zones win over grid, smallest area wins among named", () => {
    const big = customZone({
      id: "big",
      rect: { xMm: 4667, yMm: 3333, widthMm: 2333, heightMm: 1667 },
    });
    const small = customZone({
      id: "small",
      rect: { xMm: 5000, yMm: 3500, widthMm: 500, heightMm: 500 },
    });
    expect(zoneAtPoint([...zones, big], 6000, 4000)?.id).toBe("big");
    expect(zoneAtPoint([...zones, big, small], 5100, 3600)?.id).toBe("small");
    // a named zone wins even when larger than the grid cell
    expect(zoneAtPoint([...zones, big], 4700, 3400)?.id).toBe("big");
  });
});

describe("zoneLabel (#352)", () => {
  const dsl = generateGridZones(DIMS, FRONT_BOTTOM).find((z) => z.shorthand === "DSL")!;

  it("formats grid zones in en / fr / both", () => {
    expect(zoneLabel(dsl, "en")).toBe("DSL");
    expect(zoneLabel(dsl, "fr")).toBe("avant-scène cour");
    expect(zoneLabel(dsl, "both")).toBe("DSL · avant-scène cour");
  });

  it("falls back to the name for custom zones without shorthand/frName", () => {
    const zone = customZone();
    expect(zoneLabel(zone, "en")).toBe("Balcony");
    expect(zoneLabel(zone, "fr")).toBe("Balcony");
    expect(zoneLabel(zone, "both")).toBe("Balcony");
  });

  it("uses the shorthand when present on a custom zone", () => {
    const zone = customZone({ shorthand: "BAL" });
    expect(zoneLabel(zone, "en")).toBe("BAL");
    expect(zoneLabel(zone, "fr")).toBe("Balcony");
    expect(zoneLabel(zone, "both")).toBe("BAL");
  });
});
