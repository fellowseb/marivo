import { describe, expect, it } from "vitest";
import {
  clipPolygonByConvex,
  clipPolygonToRect,
  detectStageFront,
  frontFromAreaWalls,
  frontMarkerPoints,
  pickFrontWallId,
  generateGridZones,
  moveZone,
  nextZoneColor,
  resizeZoneEdge,
  stageRectMm,
  stageSideClipPolygon,
  zoneAtPoint,
  zoneEdgeNear,
  zoneLabelCenter,
  zoneOutlinePoints,
  resolveStageFront,
  ZONE_COLOR_PALETTE,
  zoneLabel,
  zoneLabelLangForLanguage,
  type StageFront,
  type StageZone,
} from "./blocking-zones.lib";
import { pointInPolygon, polygonArea } from "@marivo/floorplan";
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
    expect(detectStageFront(floorplan, DIMS)).toEqual({
      edge: "bottom",
      offsetMm: 5000,
      // the default stage-front wall is inset by half the wall thickness
      spanMm: { min: 50, max: 6950 },
      line: { a: { x: 50, y: 5000 }, b: { x: 6950, y: 5000 } },
    });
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
      areas: [],
      objects: [],
    };
    // line at y=2000, closer to the top edge -> audience on top
    expect(detectStageFront(floorplan, DIMS)).toEqual({
      edge: "top",
      offsetMm: 2000,
      spanMm: { min: 0, max: 7000 },
      line: { a: { x: 0, y: 2000 }, b: { x: 7000, y: 2000 } },
    });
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
      areas: [],
      objects: [],
    };
    expect(detectStageFront(floorplan, DIMS)).toEqual({
      edge: "left",
      offsetMm: 2000,
      spanMm: { min: 0, max: 7000 },
      line: { a: { x: 2000, y: 0 }, b: { x: 2000, y: 7000 } },
    });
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

  it("spans the designated line's extent so the grid follows it sideways", () => {
    const front: StageFront = { edge: "bottom", offsetMm: 5000, spanMm: { min: 1000, max: 5000 } };
    expect(stageRectMm(DIMS, front)).toEqual({ xMm: 1000, yMm: 0, widthMm: 4000, heightMm: 5000 });

    const zones = generateGridZones(DIMS, front);
    expect(Math.min(...zones.map((z) => z.rect.xMm))).toBe(1000);
    expect(Math.max(...zones.map((z) => z.rect.xMm + z.rect.widthMm))).toBe(5000);
  });

  it("spans the line's y-extent for a vertical front", () => {
    const front: StageFront = { edge: "left", offsetMm: 2000, spanMm: { min: 500, max: 4500 } };
    expect(stageRectMm(DIMS, front)).toEqual({
      xMm: 2000,
      yMm: 500,
      widthMm: 5000,
      heightMm: 4000,
    });
  });

  it("falls back to the whole plan for a degenerate span", () => {
    const front: StageFront = { edge: "bottom", offsetMm: 5000, spanMm: { min: 100, max: 100 } };
    expect(stageRectMm(DIMS, front)).toEqual({ xMm: 0, yMm: 0, widthMm: 7000, heightMm: 5000 });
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

describe("zoneLabelLangForLanguage (#352)", () => {
  it("maps i18next language tags to the zone label language", () => {
    expect(zoneLabelLangForLanguage("en")).toBe("en");
    expect(zoneLabelLangForLanguage("en-US")).toBe("en");
    expect(zoneLabelLangForLanguage("fr")).toBe("fr");
    expect(zoneLabelLangForLanguage("fr-FR")).toBe("fr");
    expect(zoneLabelLangForLanguage("FR")).toBe("fr");
    expect(zoneLabelLangForLanguage("de")).toBe("en");
  });
});

describe("zone editing helpers (#352 milestone 3)", () => {
  const DIMS = { width: 7000, height: 7000 };
  const FRONT = { edge: "bottom", offsetMm: 5000 } as const;

  it("moveZone translates a zone, rounds, and no-ops on zero delta", () => {
    const zones = generateGridZones(DIMS, FRONT);
    const dsl = zones.find((z) => z.shorthand === "DSL")!;
    const moved = moveZone(zones, dsl.id, 100.4, -50.6);
    const movedDsl = moved.find((z) => z.id === dsl.id)!;
    expect(movedDsl.rect.xMm).toBe(dsl.rect.xMm + 100);
    expect(movedDsl.rect.yMm).toBe(dsl.rect.yMm - 51);
    expect(moveZone(zones, dsl.id, 0, 0)).toBe(zones);
    // other zones untouched
    expect(moved.find((z) => z.shorthand === "USR")?.rect).toEqual(
      zones.find((z) => z.shorthand === "USR")?.rect,
    );
  });

  it("resizeZoneEdge resizes a named zone independently, clamped to the minimum size", () => {
    const zone = customZone({ rect: { xMm: 1000, yMm: 1000, widthMm: 2000, heightMm: 1000 } });
    const resized = resizeZoneEdge([zone], zone.id, "left", 1500);
    expect(resized[0].rect).toEqual({ xMm: 1500, yMm: 1000, widthMm: 1500, heightMm: 1000 });
    // dragging the left edge past right-MIN clamps at MIN_ZONE_MM width
    const clamped = resizeZoneEdge([zone], zone.id, "left", 99999);
    expect(clamped[0].rect.widthMm).toBe(100);
    expect(clamped[0].rect.xMm).toBe(2900);
    // no-op returns the same array
    expect(resizeZoneEdge([zone], zone.id, "left", 1000)).toEqual([zone]);
    expect(resizeZoneEdge([zone], zone.id, "left", 1000)[0]).toBe(zone);
  });

  it("resizeZoneEdge drags the whole connected grid boundary line (hybrid linked edges)", () => {
    const zones = generateGridZones(DIMS, FRONT);
    // vertical line x=4667 shared by 6 cells (3 cour-column left edges + 3 centre-column right edges)
    const dsl = zones.find((z) => z.shorthand === "DSL")!;
    const next = resizeZoneEdge(zones, dsl.id, "left", 5000);
    const byId = (id: string) => next.find((z) => z.id === id)!;
    const edgeX = (z: StageZone, e: "left" | "right") =>
      e === "left" ? z.rect.xMm : z.rect.xMm + z.rect.widthMm;
    // all 6 cells on the line moved to x=5000
    for (const s of ["DSL", "SL", "USL"]) {
      expect(edgeX(byId(`grid-${s.toLowerCase()}`), "left")).toBe(5000);
    }
    for (const s of ["DSC", "C", "USC"]) {
      expect(edgeX(byId(`grid-${s.toLowerCase()}`), "right")).toBe(5000);
    }
    // cells off the line are untouched
    expect(byId("grid-usr").rect).toEqual(zones.find((z) => z.shorthand === "USR")!.rect);
    // the grid is still a gapless partition of the stage
    const area = next.reduce((s, z) => s + z.rect.widthMm * z.rect.heightMm, 0);
    expect(area).toBe(7000 * 5000);
  });

  it("resizeZoneEdge links horizontal lines too", () => {
    const zones = generateGridZones(DIMS, FRONT);
    // horizontal line y=1667 between the fond and milieu rows
    const c = zones.find((z) => z.shorthand === "C")!;
    const next = resizeZoneEdge(zones, c.id, "top", 2000);
    const byShorthand = (s: string) => next.find((z) => z.shorthand === s)!;
    // fond-row cells' bottom edges and milieu-row cells' top edges all at y=2000
    for (const s of ["USL", "USC", "USR"]) {
      const z = byShorthand(s);
      expect(z.rect.yMm + z.rect.heightMm).toBe(2000);
    }
    for (const s of ["SL", "C", "SR"]) {
      expect(byShorthand(s).rect.yMm).toBe(2000);
    }
    // avant row untouched
    expect(byShorthand("DSL").rect.yMm).toBe(3333);
  });

  it("resizeZoneEdge never shrinks a zone below the minimum, even when linked", () => {
    const zones = generateGridZones(DIMS, FRONT);
    const dsl = zones.find((z) => z.shorthand === "DSL")!;
    const next = resizeZoneEdge(zones, dsl.id, "left", -100000);
    for (const z of next) {
      expect(z.rect.widthMm).toBeGreaterThanOrEqual(100);
      expect(z.rect.heightMm).toBeGreaterThanOrEqual(100);
    }
  });

  it("zoneEdgeNear hit-tests edge segments with point-to-segment distance", () => {
    const zone = customZone({ rect: { xMm: 1000, yMm: 1000, widthMm: 2000, heightMm: 1000 } });
    expect(zoneEdgeNear(zone, { x: 1000, y: 1500 }, 50)).toBe("left");
    expect(zoneEdgeNear(zone, { x: 3000, y: 1500 }, 50)).toBe("right");
    expect(zoneEdgeNear(zone, { x: 2000, y: 1000 }, 50)).toBe("top");
    expect(zoneEdgeNear(zone, { x: 2000, y: 2000 }, 50)).toBe("bottom");
    expect(zoneEdgeNear(zone, { x: 2000, y: 1500 }, 50)).toBeNull();
    // beyond the segment end: distance to the endpoint counts
    expect(zoneEdgeNear(zone, { x: 1000, y: 2100 }, 150)).toBe("left");
    expect(zoneEdgeNear(zone, { x: 1000, y: 2100 }, 50)).toBeNull();
  });
});

describe("resolveStageFront fallbacks (#352)", () => {
  const DIMS = { width: 7000, height: 7000 };

  const floorplanWith = (
    walls: PlanFloorplan["walls"],
    objects: PlanFloorplan["objects"],
  ): PlanFloorplan => ({
    version: 1,
    walls,
    areas: [],
    objects,
  });

  const seat = (xMm: number, yMm: number) => ({
    id: `seat-${xMm}-${yMm}`,
    kind: "seat" as const,
    xMm,
    yMm,
    widthMm: 600,
    heightMm: 450,
  });

  it("prefers the stageFront wall over seats", () => {
    const fp = floorplanWith(
      [
        {
          id: "sf",
          a: { x: 0, y: 5000 },
          b: { x: 7000, y: 5000 },
          thickness: 100,
          data: { semantics: { type: "generic" }, style: { role: "stageFront" } },
        },
      ],
      [seat(1000, 5500)], // seats below the line — the seats path would give offset 5500
    );
    // the wall path wins: offset comes from the wall (5000), not the seats (5500)
    expect(resolveStageFront(fp, DIMS)).toEqual({
      front: {
        edge: "bottom",
        offsetMm: 5000,
        spanMm: { min: 0, max: 7000 },
        line: { a: { x: 0, y: 5000 }, b: { x: 7000, y: 5000 } },
      },
      source: "wall",
    });
  });

  it("infers the audience edge from the seats and stops the grid at the seat strip", () => {
    // plan-26-like: no stageFront wall, 24 seats at y 5250..6700
    const seats = [seat(1000, 5250), seat(3000, 5250), seat(1000, 6250), seat(3000, 6250)];
    const fp = floorplanWith([], seats);
    expect(resolveStageFront(fp, DIMS)).toEqual({
      front: { edge: "bottom", offsetMm: 5250 },
      source: "seats",
    });
  });

  it("detects a top audience from seats", () => {
    const fp = floorplanWith([], [seat(1000, 200), seat(3000, 650)]);
    // rearmost seat bottom = 650 + 450 = 1100 -> stage starts below the strip
    expect(resolveStageFront(fp, DIMS)).toEqual({
      front: { edge: "top", offsetMm: 1100 },
      source: "seats",
    });
  });

  it("detects a left audience from seats", () => {
    const fp = floorplanWith([], [seat(100, 1000), seat(100, 3000)]);
    // rightmost seat edge = 100 + 600 = 700 -> stage starts at x=700
    expect(resolveStageFront(fp, DIMS)).toEqual({
      front: { edge: "left", offsetMm: 700 },
      source: "seats",
    });
  });

  it("defaults to the bottom edge over the full plan when there is nothing to detect", () => {
    expect(resolveStageFront(floorplanWith([], []), DIMS)).toEqual({
      front: { edge: "bottom", offsetMm: 7000 },
      source: "default",
    });
  });
});

describe("zone default colors (#352)", () => {
  const DIMS = { width: 7000, height: 7000 };
  const FRONT = { edge: "bottom", offsetMm: 5000 } as const;

  it("assigns a distinct palette color to each generated grid cell", () => {
    const zones = generateGridZones(DIMS, FRONT);
    const colors = zones.map((z) => z.color);
    expect(colors.every((c) => typeof c === "string" && c.startsWith("#"))).toBe(true);
    expect(new Set(colors).size).toBe(9);
    // assigned by zone number: DSL (1) gets the first palette color
    expect(zones.find((z) => z.shorthand === "DSL")?.color).toBe(ZONE_COLOR_PALETTE[0]);
    expect(zones.find((z) => z.shorthand === "USR")?.color).toBe(ZONE_COLOR_PALETTE[8]);
  });

  it("nextZoneColor picks the least-used palette color", () => {
    expect(nextZoneColor([])).toBe(ZONE_COLOR_PALETTE[0]);
    const zones = generateGridZones(DIMS, FRONT);
    // all 9 palette colors used once -> wraps around to the first
    expect(nextZoneColor(zones)).toBe(ZONE_COLOR_PALETTE[0]);
    const withExtra = [...zones, customZone({ color: ZONE_COLOR_PALETTE[0] })];
    expect(nextZoneColor(withExtra)).toBe(ZONE_COLOR_PALETTE[1]);
  });
});

describe("stage area front edge (#356)", () => {
  const walls = [
    { id: "top", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 },
    { id: "bottom", a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 }, thickness: 100 },
    { id: "left", a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, thickness: 100 },
  ];
  const seats = [
    { id: "s1", kind: "seat" as const, xMm: 1000, yMm: 3200, widthMm: 500, heightMm: 500 },
  ];

  it("resolveStageFront prefers the stage area front edge over legacy sources", () => {
    const floorplan = {
      version: 1 as const,
      walls,
      areas: [
        {
          id: "a1",
          wallIds: ["top", "bottom", "left"],
          data: { isStage: true, frontWallId: "top" },
        },
      ],
      objects: seats,
    };
    const resolved = resolveStageFront(floorplan, DIMS);
    expect(resolved.source).toBe("area");
    // front wall = top wall at y=0; the area lies BELOW it -> audience above
    // (edge from the area position, not the seats heuristic)
    expect(resolved.front.edge).toBe("top");
    expect(resolved.front.offsetMm).toBe(0);
    expect(resolved.front.spanMm).toEqual({ min: 0, max: 4000 });
    // the grid fills the stage area (boundary walls bbox 0..4000 x 0..3000)
    expect(resolved.front.fillRect).toEqual({
      xMm: 0,
      yMm: 0,
      widthMm: 4000,
      heightMm: 3000,
    });
  });

  it("resolveStageFront falls through when the front wall id dangles", () => {
    const floorplan = {
      version: 1 as const,
      walls,
      areas: [{ id: "a1", wallIds: ["top"], data: { isStage: true, frontWallId: "deleted" } }],
      objects: seats,
    };
    // no legacy role wall -> seats fallback
    expect(resolveStageFront(floorplan, DIMS).source).toBe("seats");
  });

  it("pickFrontWallId picks the boundary wall nearest the seats", () => {
    expect(pickFrontWallId(["top", "bottom", "left"], walls, seats)).toBe("bottom");
  });

  it("pickFrontWallId falls back to the bottom-most wall without seats", () => {
    expect(pickFrontWallId(["top", "bottom", "left"], walls, [])).toBe("bottom");
    expect(pickFrontWallId([], walls, [])).toBeNull();
  });

  it("frontMarkerPoints draws a small triangle orthogonal to the edge", () => {
    const polygon = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    // front wall = bottom wall (y=3000): outward (away from the area) is +y
    const pts = frontMarkerPoints(polygon, { a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 } })!;
    expect(pts).toHaveLength(6);
    // axis orthogonal to the (horizontal) edge: the tip and the base
    // midpoint share x = 2000 (the wall midpoint)
    expect(pts[0]).toBe(2000);
    expect((pts[2] + pts[4]) / 2).toBe(2000);
    // tip 350mm out from the wall, base 80mm out, base parallel to the edge
    expect(pts[1]).toBe(3350);
    expect(pts[3]).toBe(3080);
    expect(pts[5]).toBe(3080);
    // base half-width 140mm along the edge
    expect(Math.abs(pts[2] - pts[4])).toBe(280);
    // degenerate geometry -> null
    expect(
      frontMarkerPoints(polygon, { a: { x: 2000, y: 1500 }, b: { x: 2000, y: 1500 } }),
    ).toBeNull();
    expect(frontMarkerPoints([], { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } })).toBeNull();
  });
});

describe("frontFromAreaWalls (#356)", () => {
  // a 2000x2000mm room at x 1000..3000, y 500..2500
  const room = [
    { id: "top", a: { x: 1000, y: 500 }, b: { x: 3000, y: 500 }, thickness: 100 },
    { id: "bottom", a: { x: 3000, y: 2500 }, b: { x: 1000, y: 2500 }, thickness: 100 },
    { id: "left", a: { x: 1000, y: 2500 }, b: { x: 1000, y: 500 }, thickness: 100 },
    { id: "right", a: { x: 3000, y: 500 }, b: { x: 3000, y: 2500 }, thickness: 100 },
  ];
  const byId = (id: string) => room.find((w) => w.id === id)!;

  it("orients the audience edge opposite the area, whatever the front wall", () => {
    // front = bottom wall: area above -> audience below
    expect(frontFromAreaWalls(byId("bottom"), room).edge).toBe("bottom");
    // front = top wall: area below -> audience above
    expect(frontFromAreaWalls(byId("top"), room).edge).toBe("top");
    // front = left wall: area right -> audience left
    expect(frontFromAreaWalls(byId("left"), room).edge).toBe("left");
    // front = right wall: area left -> audience right
    expect(frontFromAreaWalls(byId("right"), room).edge).toBe("right");
  });

  it("fills the area clipped to the stage side of the front line", () => {
    for (const id of ["top", "bottom", "left", "right"]) {
      const front = frontFromAreaWalls(byId(id), room);
      expect(front.fillRect).toEqual({ xMm: 1000, yMm: 500, widthMm: 2000, heightMm: 2000 });
    }
  });

  it("stageRectMm returns the fill rectangle when present", () => {
    const front = frontFromAreaWalls(byId("bottom"), room);
    expect(stageRectMm(DIMS, front)).toEqual({
      xMm: 1000,
      yMm: 500,
      widthMm: 2000,
      heightMm: 2000,
    });
  });

  it("generateGridZones orients the downstage row towards the front edge", () => {
    // front = top wall (audience above): downstage cells sit at low y,
    // upstage cells at high y, all inside the area fill rectangle
    const front = frontFromAreaWalls(byId("top"), room);
    const zones = generateGridZones(DIMS, front);
    const ds = zones.find((z) => z.shorthand === "DSC")!;
    const us = zones.find((z) => z.shorthand === "USC")!;
    expect(ds.rect.yMm).toBeLessThan(us.rect.yMm);
    for (const z of zones) {
      expect(z.rect.xMm).toBeGreaterThanOrEqual(1000);
      expect(z.rect.yMm).toBeGreaterThanOrEqual(500);
      expect(z.rect.xMm + z.rect.widthMm).toBeLessThanOrEqual(3000);
      expect(z.rect.yMm + z.rect.heightMm).toBeLessThanOrEqual(2500);
    }
  });
});

describe("grid clipping to the stage area (#356)", () => {
  const rect = { xMm: 1000, yMm: 1000, widthMm: 2000, heightMm: 2000 };

  describe("clipPolygonToRect", () => {
    it("returns the rect corners when the rect is inside the polygon", () => {
      const square = [
        { x: 0, y: 0 },
        { x: 5000, y: 0 },
        { x: 5000, y: 5000 },
        { x: 0, y: 5000 },
      ];
      const clipped = clipPolygonToRect(square, rect);
      expect(clipped).toHaveLength(4);
      expect(polygonArea(clipped)).toBe(2000 * 2000);
      for (const p of clipped) {
        expect(p.x).toBeGreaterThanOrEqual(1000);
        expect(p.x).toBeLessThanOrEqual(3000);
        expect(p.y).toBeGreaterThanOrEqual(1000);
        expect(p.y).toBeLessThanOrEqual(3000);
      }
    });

    it("returns the polygon when it is inside the rect", () => {
      const small = [
        { x: 1500, y: 1500 },
        { x: 2500, y: 1500 },
        { x: 2500, y: 2500 },
        { x: 1500, y: 2500 },
      ];
      expect(clipPolygonToRect(small, rect)).toEqual(small);
    });

    it("cuts a polygon overflowing one side", () => {
      const wide = [
        { x: 0, y: 1500 },
        { x: 5000, y: 1500 },
        { x: 5000, y: 2500 },
        { x: 0, y: 2500 },
      ];
      const clipped = clipPolygonToRect(wide, rect);
      expect(polygonArea(clipped)).toBe(2000 * 1000);
      expect(Math.min(...clipped.map((p) => p.x))).toBe(1000);
      expect(Math.max(...clipped.map((p) => p.x))).toBe(3000);
    });

    it("excludes the notch of a concave polygon", () => {
      // L-shape: full 3000x3000 minus the top-right 2000x2000 notch
      const lShape = [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
        { x: 3000, y: 1000 },
        { x: 3000, y: 3000 },
        { x: 0, y: 3000 },
      ];
      // clip window covers the notch region only: the result is a
      // zero-area degenerate trace along the notch boundary (Sutherland–
      // Hodgman keeps boundary-touching vertices), which generateGridZones
      // skips via its area guard — nothing paints in the notch.
      const clipped = clipPolygonToRect(lShape, {
        xMm: 1000,
        yMm: 0,
        widthMm: 2000,
        heightMm: 1000,
      });
      expect(polygonArea(clipped)).toBe(0);
    });

    it("returns [] when there is no overlap", () => {
      const far = [
        { x: 5000, y: 5000 },
        { x: 6000, y: 5000 },
        { x: 6000, y: 6000 },
      ];
      expect(clipPolygonToRect(far, rect)).toEqual([]);
    });
  });

  describe("generateGridZones with a clip polygon", () => {
    // L-shaped stage area on a 3000x3000 plan: full square minus the
    // top-right 1500x1500 notch
    const lArea = [
      { x: 0, y: 0 },
      { x: 1500, y: 0 },
      { x: 1500, y: 1500 },
      { x: 3000, y: 1500 },
      { x: 3000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    const lDims = { width: 3000, height: 3000 };
    const front: StageFront = {
      edge: "bottom",
      offsetMm: 3000,
      fillRect: { xMm: 0, yMm: 0, widthMm: 3000, heightMm: 3000 },
      clipPolygon: lArea,
    };

    it("paints no cell outside the area and covers the whole area surface", () => {
      const zones = generateGridZones(lDims, front);
      expect(zones.length).toBeGreaterThan(0);
      expect(zones.length).toBeLessThan(9); // notch cells are clipped away
      for (const z of zones) {
        expect(z.points).toBeDefined();
        // every outline vertex lies inside (or on) the area
        for (const p of z.points!) {
          expect(pointInPolygon({ x: p.xMm, y: p.yMm }, lArea, 1)).toBe(true);
        }
        // rect is the outline bbox
        const xs = z.points!.map((p) => p.xMm);
        const ys = z.points!.map((p) => p.yMm);
        expect(z.rect.xMm).toBe(Math.min(...xs));
        expect(z.rect.yMm).toBe(Math.min(...ys));
        expect(z.rect.widthMm).toBe(Math.max(...xs) - Math.min(...xs));
        expect(z.rect.heightMm).toBe(Math.max(...ys) - Math.min(...ys));
      }
      // coverage: the painted area equals the area polygon area
      const painted = zones.reduce(
        (sum, z) => sum + polygonArea(z.points!.map((p) => ({ x: p.xMm, y: p.yMm }))),
        0,
      );
      expect(painted).toBeCloseTo(polygonArea(lArea), 0);
      // coverage: sampled interior points all resolve to a zone
      for (let x = 150; x < 3000; x += 300) {
        for (let y = 150; y < 3000; y += 300) {
          if (!pointInPolygon({ x, y }, lArea, 1)) continue;
          expect(zoneAtPoint(zones, x, y)).not.toBeNull();
        }
      }
      // the notch itself resolves to no zone
      expect(zoneAtPoint(zones, 2250, 750)).toBeNull();
    });

    it("keeps rect-only cells when no clip polygon is given", () => {
      const zones = generateGridZones(lDims, { ...front, clipPolygon: undefined });
      expect(zones).toHaveLength(9);
      expect(zones.every((z) => z.points === undefined)).toBe(true);
    });
  });

  describe("polygon zones: hit-testing, labels, editing guards", () => {
    // L-shaped cell: 300x300 square minus the top-right 200x200 notch
    const lCell = customZone({
      id: "grid-dsl",
      kind: "grid",
      rect: { xMm: 0, yMm: 0, widthMm: 300, heightMm: 300 },
      points: [
        { xMm: 0, yMm: 0 },
        { xMm: 100, yMm: 0 },
        { xMm: 100, yMm: 100 },
        { xMm: 300, yMm: 100 },
        { xMm: 300, yMm: 300 },
        { xMm: 0, yMm: 300 },
      ],
    });

    it("zoneAtPoint uses the outline, not the bounding box", () => {
      expect(zoneAtPoint([lCell], 50, 50)?.id).toBe("grid-dsl"); // inside the L
      expect(zoneAtPoint([lCell], 250, 50)).toBeNull(); // in the notch (inside bbox)
      expect(zoneAtPoint([lCell], 250, 250)?.id).toBe("grid-dsl");
    });

    it("zoneLabelCenter is the painted-outline centroid, not the bbox center", () => {
      const c = zoneLabelCenter(lCell);
      // bbox center would be (150, 150); the centroid shifts toward the
      // painted mass (down-left), excluding the notch
      expect(c.xMm).toBeCloseTo(135.71, 1);
      expect(c.yMm).toBeCloseTo(178.57, 1);
      expect(c.xMm).not.toBe(150);
      expect(c.yMm).not.toBe(150);
      // rect zones keep the rect center
      expect(zoneLabelCenter(customZone())).toEqual({ xMm: 500, yMm: 500 });
    });

    it("zoneOutlinePoints flattens the outline, null for rect zones", () => {
      expect(zoneOutlinePoints(lCell)).toEqual([
        0, 0, 100, 0, 100, 100, 300, 100, 300, 300, 0, 300,
      ]);
      expect(zoneOutlinePoints(customZone())).toBeNull();
    });

    it("moveZone translates the outline with the rect", () => {
      const moved = moveZone([lCell], "grid-dsl", 10, 20)[0];
      expect(moved.rect).toEqual({ xMm: 10, yMm: 20, widthMm: 300, heightMm: 300 });
      expect(moved.points![0]).toEqual({ xMm: 10, yMm: 20 });
      expect(moved.points![4]).toEqual({ xMm: 310, yMm: 320 });
    });

    it("clipped cells are not edge-resizable (reshape via regeneration)", () => {
      expect(zoneEdgeNear(lCell, { x: 0, y: 150 }, 50)).toBeNull();
      expect(resizeZoneEdge([lCell], "grid-dsl", "left", 50)).toEqual([lCell]);
      // plain grid cells still resize
      const plain = customZone({ id: "g", kind: "grid" });
      expect(zoneEdgeNear(plain, { x: 0, y: 500 }, 50)).toBe("left");
    });
  });
});

describe("grid definition starts from the front edge (#356)", () => {
  // a 3000x3000 square area whose front line crosses it at y=1500
  // (interior front wall): the audience side must not be gridded and the
  // rows must stack upstage from the front line
  const square = [
    { x: 0, y: 0 },
    { x: 3000, y: 0 },
    { x: 3000, y: 3000 },
    { x: 0, y: 3000 },
  ];
  const dims = { width: 3000, height: 3000 };

  it("stageSideClipPolygon keeps only the stage side of the front line", () => {
    const front: StageFront = { edge: "bottom", offsetMm: 1500 };
    const clipped = stageSideClipPolygon(square, front);
    expect(Math.max(...clipped.map((p) => p.y))).toBe(1500);
    expect(polygonArea(clipped)).toBeCloseTo(3000 * 1500, 0);
    // an area entirely on the stage side is unchanged
    const inside = stageSideClipPolygon(square, { edge: "bottom", offsetMm: 3000 });
    expect(polygonArea(inside)).toBeCloseTo(polygonArea(square), 0);
  });

  it("anchors the rows on the front line and paints nothing audience-side", () => {
    const front: StageFront = {
      edge: "bottom",
      offsetMm: 1500,
      clipPolygon: square,
    };
    const zones = generateGridZones(dims, front);
    expect(zones.length).toBeGreaterThan(0);
    // nothing paints beyond the front line (y > 1500)
    for (const z of zones) {
      for (const p of z.points!) {
        expect(p.yMm).toBeLessThanOrEqual(1500);
      }
    }
    // rows anchored on the front line: depth = 1500, thirds at 0/500/1000/1500;
    // the downstage row touches the front edge
    const dsc = zones.find((z) => z.shorthand === "DSC")!;
    expect(dsc.rect.yMm + dsc.rect.heightMm).toBe(1500);
    expect(dsc.rect.yMm).toBe(1000);
    const usc = zones.find((z) => z.shorthand === "USC")!;
    expect(usc.rect.yMm).toBe(0);
    expect(usc.rect.yMm + usc.rect.heightMm).toBe(500);
    // painted surface = the stage side only
    const painted = zones.reduce(
      (sum, z) => sum + polygonArea(z.points!.map((p) => ({ x: p.xMm, y: p.yMm }))),
      0,
    );
    expect(painted).toBeCloseTo(3000 * 1500, 0);
    // hit-testing: audience side resolves to no zone, stage side is covered
    expect(zoneAtPoint(zones, 1500, 2000)).toBeNull();
    for (let x = 150; x < 3000; x += 300) {
      for (let y = 150; y < 1500; y += 300) {
        expect(zoneAtPoint(zones, x, y)).not.toBeNull();
      }
    }
  });

  it("anchors on the front line for the other edges too", () => {
    // audience above (edge top), front line at y=1500: stage side is y >= 1500,
    // downstage row touches the line from below
    const zones = generateGridZones(dims, {
      edge: "top",
      offsetMm: 1500,
      clipPolygon: square,
    });
    const dsc = zones.find((z) => z.shorthand === "DSC")!;
    expect(dsc.rect.yMm).toBe(1500);
    for (const z of zones) {
      for (const p of z.points!) {
        expect(p.yMm).toBeGreaterThanOrEqual(1500);
      }
    }
    // audience at low x (edge left), front line at x=1500
    const zonesLeft = generateGridZones(dims, {
      edge: "left",
      offsetMm: 1500,
      clipPolygon: square,
    });
    const dsl = zonesLeft.find((z) => z.shorthand === "DSL")!;
    expect(dsl.rect.xMm).toBe(1500);
    for (const z of zonesLeft) {
      for (const p of z.points!) {
        expect(p.xMm).toBeGreaterThanOrEqual(1500);
      }
    }
  });

  it("returns no grid when the area lies entirely on the audience side", () => {
    const zones = generateGridZones(dims, {
      edge: "bottom",
      offsetMm: 100, // front line near the top: almost everything is audience-side
      clipPolygon: [
        { x: 0, y: 2000 },
        { x: 3000, y: 2000 },
        { x: 3000, y: 3000 },
        { x: 0, y: 3000 },
      ],
    });
    expect(zones).toEqual([]);
  });
});

describe("grid orthogonal to the front edge (#356)", () => {
  // the axis-aligned reference config (square area 0..3000, front wall at
  // y=2250, audience at high y) rotated by 30°: the grid must follow the
  // edge, not the plan axes
  const TH = Math.PI / 6;
  const cos = Math.cos(TH);
  const sin = Math.sin(TH);
  const R = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const square = [R(0, 0), R(3000, 0), R(3000, 3000), R(0, 3000)];
  const lineA = R(0, 2250);
  const lineB = R(3000, 2250);
  const d = R(1, 0); // along the edge
  const n = R(0, -1); // upstage normal (toward the area)
  const f = { x: -n.x, y: -n.y }; // facing the audience
  const L = { x: f.y, y: -f.x }; // actor's left
  const sOf = (p: { xMm: number; yMm: number }) =>
    (p.xMm - lineA.x) * n.x + (p.yMm - lineA.y) * n.y;
  const uOf = (p: { xMm: number; yMm: number }) =>
    (p.xMm - lineA.x) * L.x + (p.yMm - lineA.y) * L.y;
  const front: StageFront = {
    edge: "bottom",
    offsetMm: Math.round((lineA.y + lineB.y) / 2),
    clipPolygon: square,
    line: { a: lineA, b: lineB },
  };
  const dims = { width: 7000, height: 7000 };

  it("generates cells orthogonal to a diagonal front edge", () => {
    const zones = generateGridZones(dims, front);
    // the griddable region is the rotated 3000x2250 rect -> 9 unclipped cells
    expect(zones).toHaveLength(9);
    for (const z of zones) {
      expect(z.points).toHaveLength(4);
      // every outline edge is parallel to the edge (d) or orthogonal to it (n)
      const pts = z.points!;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        const ex = q.xMm - p.xMm;
        const ey = q.yMm - p.yMm;
        const len = Math.hypot(ex, ey);
        expect(len).toBeGreaterThan(100);
        const ux = ex / len;
        const uy = ey / len;
        const alongEdge = Math.abs(ux * d.x + uy * d.y);
        const alongNormal = Math.abs(ux * n.x + uy * n.y);
        expect(Math.max(alongEdge, alongNormal)).toBeGreaterThan(0.999);
      }
    }
  });

  it("anchors the downstage row on the true front line, nothing audience-side", () => {
    const zones = generateGridZones(dims, front);
    for (const z of zones) {
      for (const p of z.points!) {
        expect(sOf(p)).toBeGreaterThanOrEqual(-2); // stage side only (rounding)
        expect(sOf(p)).toBeLessThanOrEqual(2252);
      }
      if (z.shorthand!.startsWith("DS")) {
        // downstage row touches the front line (s = 0)
        expect(Math.min(...z.points!.map(sOf))).toBeLessThanOrEqual(2);
      }
      if (z.shorthand!.startsWith("US")) {
        expect(Math.max(...z.points!.map(sOf))).toBeGreaterThanOrEqual(2248);
      }
    }
    // painted surface = the stage side of the square (3000 x 2250)
    const painted = zones.reduce(
      (sum, z) => sum + polygonArea(z.points!.map((p) => ({ x: p.xMm, y: p.yMm }))),
      0,
    );
    expect(painted).toBeGreaterThan(6_700_000);
    expect(painted).toBeLessThan(6_800_000);
  });

  it("covers the stage side and labels cour/jardin from the actor's perspective", () => {
    const zones = generateGridZones(dims, front);
    // coverage: sampled frame points inside the area and on the stage side
    for (let u = 100; u < 3000; u += 250) {
      for (let s = 100; s < 2250; s += 250) {
        const p = {
          x: lineA.x + u * L.x + s * n.x,
          y: lineA.y + u * L.y + s * n.y,
        };
        if (!pointInPolygon(p, square, 1)) continue;
        expect(zoneAtPoint(zones, p.x, p.y)).not.toBeNull();
      }
    }
    // audience side resolves to no zone
    const audiencePt = { x: lineA.x + 1500 * L.x - 200 * n.x, y: lineA.y + 1500 * L.y - 200 * n.y };
    expect(zoneAtPoint(zones, audiencePt.x, audiencePt.y)).toBeNull();
    // cour (actor's left) = high u: DSL sits at higher u than DSR
    const uOfZone = (shorthand: string) => {
      const c = zoneLabelCenter(zones.find((z) => z.shorthand === shorthand)!);
      return uOf(c);
    };
    expect(uOfZone("DSL")).toBeGreaterThan(uOfZone("DSR"));
    // downstage cells sit at lower s than upstage cells
    const sOfZone = (shorthand: string) => {
      const c = zoneLabelCenter(zones.find((z) => z.shorthand === shorthand)!);
      return sOf(c);
    };
    expect(sOfZone("DSC")).toBeLessThan(sOfZone("USC"));
  });

  it("breaks the center-tie by the edge derivation, whatever the wall direction", () => {
    // horizontal front line through the area center (y=1500): edge derivation
    // says audience at low y ("top"), so the stage side is y >= 1500
    const axisSquare = [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    for (const line of [
      { a: { x: 0, y: 1500 }, b: { x: 3000, y: 1500 } },
      { a: { x: 3000, y: 1500 }, b: { x: 0, y: 1500 } }, // reversed draw direction
    ]) {
      const zones = generateGridZones(dims, {
        edge: "top",
        offsetMm: 1500,
        clipPolygon: axisSquare,
        line,
      });
      expect(zones.length).toBeGreaterThan(0);
      for (const z of zones) {
        for (const p of z.points!) {
          expect(p.yMm).toBeGreaterThanOrEqual(1498);
        }
      }
    }
  });
});

describe("clipPolygonByConvex (#356)", () => {
  const subject = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 4000 },
    { x: 0, y: 4000 },
  ];
  // a diamond (rotated square) fully inside the subject
  const diamond = [
    { x: 2000, y: 500 },
    { x: 3500, y: 2000 },
    { x: 2000, y: 3500 },
    { x: 500, y: 2000 },
  ];

  it("clips a subject by a rotated convex quad", () => {
    const clipped = clipPolygonByConvex(subject, diamond);
    expect(polygonArea(clipped)).toBeCloseTo(polygonArea(diamond), 0);
    for (const p of clipped) {
      expect(pointInPolygon(p, diamond, 1)).toBe(true);
    }
  });

  it("is winding-agnostic", () => {
    const a = clipPolygonByConvex(subject, diamond);
    const b = clipPolygonByConvex(subject, [...diamond].reverse());
    expect(polygonArea(a)).toBeCloseTo(polygonArea(b), 6);
  });

  it("handles concave subjects and returns [] without overlap", () => {
    const lShape = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 3000, y: 1000 },
      { x: 3000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    // clip quad covering only the notch
    const notch = [
      { x: 1000, y: -500 },
      { x: 3500, y: -500 },
      { x: 3500, y: 1000 },
      { x: 1000, y: 1000 },
    ];
    expect(polygonArea(clipPolygonByConvex(lShape, notch))).toBe(0);
    const far = [
      { x: 10000, y: 10000 },
      { x: 11000, y: 10000 },
      { x: 11000, y: 11000 },
      { x: 10000, y: 11000 },
    ];
    expect(clipPolygonByConvex(subject, far)).toEqual([]);
  });
});
