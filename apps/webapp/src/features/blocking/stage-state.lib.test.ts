import { describe, expect, it } from "vitest";
import {
  ARMCHAIR_ROWS,
  CHARACTER_RADIUS_MM,
  DEFAULT_STAGE_GRID_MM,
  WALL_THICKNESS_MM,
  addCharacter,
  addElement,
  addOpening,
  commitHistory,
  createDefaultFloorplan,
  createEmptyStagePlanState,
  createGroup,
  createProp,
  ensureCharactersOnStage,
  findElement,
  fitScalePxPerMm,
  initHistory,
  missingCharacters,
  missingElements,
  moveElement,
  openingSpanMm,
  openingsOf,
  redoHistory,
  canMoveElementOrder,
  moveElementOrder,
  removeConfiguration,
  removeCue,
  removeElement,
  removeOpening,
  openingAtPoint,
  resolveWallSnap,
  sceneBoundsMm,
  wallDrawSegments,
  removeGroup,
  resizeElement,
  setActiveConfiguration,
  setOnStage,
  setRotation,
  gridLinePoints,
  snapMmToGrid,
  undoHistory,
  updateConfiguration,
  updateElement,
  updateOpening,
  wallLengthMm,
  activeConfiguration,
  addConfiguration,
  createConfiguration,
  ensureStateConfigurations,
  DEFAULT_CHARACTER_CONFIG_NAME,
  type StageElement,
} from "./stage-state.lib";

const char = (id: string, refId: string): StageElement => ({
  id,
  kind: "character",
  refId,
  label: refId,
  parentId: null,
  xMm: 1000,
  yMm: 2000,
  layer: "characters",
});

describe("stage-state lib (#210)", () => {
  it("createEmptyStagePlanState: schemaVersion 2, default 7m x 7m plan (5m stage + 2m audience) with the default floorplan (#330)", () => {
    const s = createEmptyStagePlanState("Acte I");
    expect(s.schemaVersion).toBe(2);
    expect(s.plan.name).toBe("Acte I");
    expect(s.plan.dimensionsMm).toEqual({ width: 7_000, height: 7_000 });
    expect(s.plan.floorplan.walls.length).toBeGreaterThan(0);
    expect(s.elements).toEqual([]);
  });

  it("createDefaultFloorplan: center-line walls + stage-front line + 3 rows of armchair objects (#330)", () => {
    const fp = createDefaultFloorplan({ width: 7_000, height: 7_000 });
    // back + left + right walls, plus the stage-front line that closes the
    // stage topology (the downstage edge stays visually open)
    expect(fp.walls.map((w) => w.id).sort()).toEqual([
      "stage-front",
      "wall-back",
      "wall-left",
      "wall-right",
    ]);
    const front = fp.walls.find((w) => w.id === "stage-front")!;
    expect(front.data?.style?.role).toBe("stageFront");
    expect(front.a.y).toBe(5_000);
    expect(front.b.y).toBe(5_000);
    // walls are center-lines with an absolute thickness
    for (const w of fp.walls) {
      expect(w.thickness).toBe(WALL_THICKNESS_MM);
    }
    // 3 rows of armchair objects in the audience strip, with an aisle gap
    // below the stage-front line (first row at y=5400), none on the stage
    const chairs = fp.objects;
    expect(chairs.every((o) => o.kind === "seat")).toBe(true);
    expect(chairs.length).toBe(ARMCHAIR_ROWS * 8); // 8 chairs fit in 7m at 800mm pitch
    const rows = new Set(chairs.map((c) => c.yMm));
    expect(rows.size).toBe(ARMCHAIR_ROWS);
    for (const c of chairs) {
      expect(c.yMm).toBeGreaterThanOrEqual(5_400);
      expect(c.yMm + c.heightMm).toBeLessThanOrEqual(7_000);
    }
  });

  it("snapMmToGrid snaps to the grid and never goes below 0", () => {
    expect(snapMmToGrid(124, 250)).toBe(0);
    expect(snapMmToGrid(126, 250)).toBe(250);
    expect(snapMmToGrid(375, 250)).toBe(500);
    expect(snapMmToGrid(-50, 250)).toBe(0);
    expect(snapMmToGrid(123, 0)).toBe(123); // grid disabled: plain rounding
  });

  it("gridLinePoints covers the plan rect with lines every gridMm (#312)", () => {
    // 500x500 plan, 250mm grid: 3 vertical + 3 horizontal lines (incl. borders)
    expect(gridLinePoints(500, 500, 250)).toEqual([
      [0, 0, 0, 500],
      [250, 0, 250, 500],
      [500, 0, 500, 500],
      [0, 0, 500, 0],
      [0, 250, 500, 250],
      [0, 500, 500, 500],
    ]);
    expect(gridLinePoints(100, 100, 0)).toEqual([]); // grid disabled
    expect(gridLinePoints(0, 100, 250)).toEqual([]); // empty plan
  });

  it("fitScalePxPerMm preserves aspect ratio and fits the box", () => {
    expect(fitScalePxPerMm({ width: 12_000, height: 8_000 }, 1200, 800)).toBeCloseTo(0.1);
    expect(fitScalePxPerMm({ width: 12_000, height: 8_000 }, 600, 800)).toBeCloseTo(0.05);
    expect(fitScalePxPerMm({ width: 0, height: 0 }, 600, 800)).toBe(1);
  });

  it("addElement / updateElement / findElement are immutable", () => {
    const s0 = createEmptyStagePlanState("p");
    const s1 = addElement(s0, char("e1", "c1"));
    expect(s0.elements).toHaveLength(0);
    expect(findElement(s1, "e1")?.refId).toBe("c1");
    const s2 = updateElement(s1, "e1", { label: "Dorante" });
    expect(findElement(s1, "e1")?.label).toBe("c1");
    expect(findElement(s2, "e1")?.label).toBe("Dorante");
    // id cannot be overwritten by a patch
    const s3 = updateElement(s2, "e1", { id: "hacked" } as Partial<StageElement>);
    expect(findElement(s3, "e1")).toBeTruthy();
  });

  it("updateElement enforces integer mm (API schema rejects floats)", () => {
    const s1 = addElement(createEmptyStagePlanState("p"), char("e1", "c1"));
    // e.g. center minus half of an odd width produces x.5
    const s2 = updateElement(s1, "e1", {
      xMm: 1000.5,
      yMm: 2000.4,
      widthMm: 801.6,
      rotationDeg: 45.4,
    });
    expect(findElement(s2, "e1")).toMatchObject({
      xMm: 1001,
      yMm: 2000,
      widthMm: 802,
      rotationDeg: 45,
    });
  });

  it("moveElement snaps coordinates to the grid", () => {
    const s1 = addElement(createEmptyStagePlanState("p"), char("e1", "c1"));
    const s2 = moveElement(s1, "e1", 1126, 2124, DEFAULT_STAGE_GRID_MM);
    // 250mm grid: 1126 -> 1250, 2124 -> 2000
    expect(findElement(s2, "e1")).toMatchObject({ xMm: 1250, yMm: 2000 });
  });

  it("setRotation rounds degrees, resizeElement snaps and has a minimum", () => {
    let s = addElement(createEmptyStagePlanState("p"), {
      ...char("e1", "c1"),
      widthMm: 800,
      heightMm: 600,
    });
    s = setRotation(s, "e1", 45.4);
    expect(findElement(s, "e1")?.rotationDeg).toBe(45);
    s = resizeElement(s, "e1", 812, 10, 250);
    expect(findElement(s, "e1")).toMatchObject({ widthMm: 750, heightMm: 250 });
  });

  it("removeElement also cleans groups and parent links", () => {
    let s = addElement(createEmptyStagePlanState("p"), char("e1", "c1"));
    s = addElement(s, char("e2", "c2"));
    s = createGroup(s, ["e1", "e2"]);
    expect(s.groups).toHaveLength(1);
    s = removeElement(s, "e1");
    expect(findElement(s, "e1")).toBeUndefined();
    expect(s.groups?.[0].elementIds).toEqual(["e2"]);
    s = removeElement(s, "e2");
    expect(s.groups).toEqual([]); // empty groups are dropped
  });

  it("createGroup / removeGroup set and clear parentId", () => {
    let s = addElement(createEmptyStagePlanState("p"), char("e1", "c1"));
    s = addElement(s, char("e2", "c2"));
    s = createGroup(s, ["e1", "e2"]);
    expect(findElement(s, "e1")?.parentId).toBe(s.groups?.[0].id);
    s = removeGroup(s, s.groups![0].id);
    expect(findElement(s, "e1")?.parentId).toBeNull();
    expect(s.groups).toEqual([]);
  });

  it("missingCharacters / ensureCharactersOnStage add only missing characters, downstage row", () => {
    const chars = [
      { id: "c1", label: "DORANTE" },
      { id: "c2", label: "CLÉON" },
    ];
    let s = ensureCharactersOnStage(createEmptyStagePlanState("p"), chars);
    expect(missingCharacters(s, chars)).toEqual([]);
    const els = s.elements.filter((el) => el.kind === "character");
    expect(els).toHaveLength(2);
    // placed on a row at 75% of the 5000mm stage depth (upstage of the front line)
    expect(els.every((el) => el.yMm === 3750)).toBe(true);
    expect(els[0].xMm).toBe(2333);
    expect(els[1].xMm).toBe(4666);
    expect(els[0].widthMm).toBe(CHARACTER_RADIUS_MM * 2);
    // idempotent: existing placements are kept
    const s2 = moveElement(s, "char-c1", 500, 500, 0);
    const s3 = ensureCharactersOnStage(s2, chars);
    expect(findElement(s3, "char-c1")).toMatchObject({ xMm: 500, yMm: 500 });
    expect(s3.elements).toHaveLength(2);
  });

  it("createProp centers a default-size prop on the stage", () => {
    const s = createProp(createEmptyStagePlanState("p"), "Table", DEFAULT_STAGE_GRID_MM);
    const prop = s.elements[0];
    expect(prop.kind).toBe("prop");
    expect(prop.layer).toBe("props");
    expect(prop).toMatchObject({ xMm: 3500, yMm: 3500, widthMm: 800, heightMm: 600 });
  });

  it("createProp places the prop at the given point, snapped to the grid (#330)", () => {
    const s = createProp(
      createEmptyStagePlanState("p"),
      "Table",
      DEFAULT_STAGE_GRID_MM,
      undefined,
      {
        xMm: 1230,
        yMm: 2770,
      },
    );
    expect(s.elements[0]).toMatchObject({ xMm: 1250, yMm: 2750 });
  });

  it("history: commit pushes past, undo/redo walk the stacks, new commit clears future", () => {
    const s0 = createEmptyStagePlanState("p");
    let h = initHistory(s0);
    const s1 = addElement(s0, char("e1", "c1"));
    const s2 = moveElement(s1, "e1", 3000, 3000, 0);
    h = commitHistory(h, s1);
    h = commitHistory(h, s2);
    expect(h.present).toBe(s2);
    expect(h.past).toHaveLength(2);
    h = undoHistory(h);
    expect(h.present).toBe(s1);
    h = undoHistory(h);
    expect(h.present).toBe(s0);
    expect(undoHistory(h).present).toBe(s0); // no-op at the bottom
    h = redoHistory(h);
    expect(h.present).toBe(s1);
    h = commitHistory(h, s2); // branching clears the future
    expect(h.future).toEqual([]);
    expect(redoHistory(h).present).toBe(s2); // no-op at the top
  });
});

describe("element configurations (#238)", () => {
  it("createProp creates a default configuration and marks it active", () => {
    const s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM);
    const el = s.elements[0];
    expect(el.configurations).toHaveLength(1);
    expect(el.activeConfigurationId).toBe(el.configurations![0].id);
    expect(activeConfiguration(el)?.visualId).toBe("prop-rect");
    expect(el.widthMm).toBe(el.configurations![0].widthMm);
  });

  it("addCharacter auto-creates the 'Main costume' configuration", () => {
    const s = addCharacter(createEmptyStagePlanState("P"), { id: "c1", label: "DORANTE" });
    const el = findElement(s, "char-c1")!;
    expect(activeConfiguration(el)?.name).toBe(DEFAULT_CHARACTER_CONFIG_NAME);
    expect(activeConfiguration(el)?.visualId).toBe("character-base");
  });

  it("ensureStateConfigurations migrates legacy elements without configurations", () => {
    const legacy = createEmptyStagePlanState("P");
    const withLegacyEl = addElement(legacy, char("char-c1", "c1"));
    const migrated = ensureStateConfigurations(withLegacyEl);
    const el = findElement(migrated, "char-c1")!;
    expect(el.configurations).toHaveLength(1);
    expect(el.activeConfigurationId).toBe(el.configurations![0].id);
    // already-migrated state is returned unchanged
    expect(ensureStateConfigurations(migrated)).toBe(migrated);
  });

  it("setActiveConfiguration switches dims/color of the element", () => {
    let s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM);
    const el = s.elements[0];
    const folded = createConfiguration({
      name: "TABLE REPLIÉE",
      visualId: "prop-table-folded",
      color: "#111111",
      widthMm: 1000,
      heightMm: 1000,
    });
    s = addConfiguration(s, el.id, folded);
    // adding a second config does not change the active one
    expect(findElement(s, el.id)!.activeConfigurationId).toBe(el.activeConfigurationId);
    s = setActiveConfiguration(s, el.id, folded.id);
    const after = findElement(s, el.id)!;
    expect(after.activeConfigurationId).toBe(folded.id);
    expect(after.widthMm).toBe(1000);
    expect(after.heightMm).toBe(1000);
    expect(after.color).toBe("#111111");
    expect(activeConfiguration(after)?.name).toBe("TABLE REPLIÉE");
    // unknown configuration id is a no-op
    expect(setActiveConfiguration(s, el.id, "cfg-nope")).toBe(s);
  });
});

describe("configuration create/edit (#238)", () => {
  it("createProp with an explicit config uses it as the only active configuration", () => {
    const cfg = createConfiguration({
      name: "TABLE DÉPLIÉE",
      visualId: "prop-table",
      color: "#8b5a2b",
      widthMm: 3000,
      heightMm: 1000,
    });
    const s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM, cfg);
    const el = s.elements[0];
    expect(el.configurations).toEqual([cfg]);
    expect(el.activeConfigurationId).toBe(cfg.id);
    expect(el.widthMm).toBe(3000);
    expect(el.heightMm).toBe(1000);
  });

  it("updateConfiguration patches the config; active config also updates the element dims/color", () => {
    let s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM);
    const el = s.elements[0];
    const cfgId = el.activeConfigurationId!;
    s = updateConfiguration(s, el.id, cfgId, { name: "Renamed", widthMm: 1000, color: "#000000" });
    const after = findElement(s, el.id)!;
    expect(after.configurations![0].name).toBe("Renamed");
    expect(after.widthMm).toBe(1000);
    expect(after.color).toBe("#000000");
    // unknown config id is a no-op
    expect(updateConfiguration(s, el.id, "cfg-nope", { name: "x" })).toBe(s);
  });
});

describe("removeConfiguration (#238)", () => {
  it("removes a config; removing the active one activates the first remaining", () => {
    let s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM);
    const el = s.elements[0];
    const firstId = el.activeConfigurationId!;
    const folded = createConfiguration({
      name: "TABLE REPLIÉE",
      visualId: "prop-table-folded",
      color: "#222222",
      widthMm: 1000,
      heightMm: 1000,
    });
    s = addConfiguration(s, el.id, folded);
    s = removeConfiguration(s, el.id, firstId);
    const after = findElement(s, el.id)!;
    expect(after.configurations).toHaveLength(1);
    expect(after.activeConfigurationId).toBe(folded.id);
    expect(after.widthMm).toBe(1000);
    expect(after.color).toBe("#222222");
    // the last remaining configuration cannot be removed
    expect(removeConfiguration(s, el.id, folded.id)).toBe(s);
  });
});

describe("moveElementOrder z-order (#238)", () => {
  it("swaps with the adjacent same-layer element and reports movability", () => {
    let s = createProp(createEmptyStagePlanState("P"), "Chair", DEFAULT_STAGE_GRID_MM);
    s = createProp(s, "Table", DEFAULT_STAGE_GRID_MM);
    const chair = s.elements[0];
    const table = s.elements[1];
    expect(canMoveElementOrder(s, chair.id, -1)).toBe(false); // already first
    expect(canMoveElementOrder(s, chair.id, 1)).toBe(true);
    s = moveElementOrder(s, chair.id, 1); // chair on top of table
    expect(s.elements.map((e) => e.label)).toEqual(["Table", "Chair"]);
    expect(canMoveElementOrder(s, chair.id, 1)).toBe(false);
    expect(canMoveElementOrder(s, chair.id, -1)).toBe(true);
    s = moveElementOrder(s, chair.id, -1);
    expect(s.elements.map((e) => e.label)).toEqual(["Chair", "Table"]);
    expect(s.elements.find((e) => e.id === table.id)).toBeTruthy();
    // characters are a different layer: props never swap with them
    const withChar = addCharacter(s, { id: "c1", label: "DORANTE" });
    expect(canMoveElementOrder(withChar, table.id, 1)).toBe(false);
  });
});

describe("setOnStage / missingElements (#238)", () => {
  it("flags a prop off-stage without removing it and lists it as missing", () => {
    const s = createProp(createEmptyStagePlanState("P"), "Table", DEFAULT_STAGE_GRID_MM);
    const id = s.elements[0].id;
    const off = setOnStage(s, id, false);
    expect(findElement(off, id)?.onStage).toBe(false);
    expect(missingElements(off, "prop").map((e) => e.id)).toEqual([id]);
    expect(missingElements(off, "character")).toEqual([]);
    // idempotent no-op
    expect(setOnStage(off, id, false)).toBe(off);
    const back = setOnStage(off, id, true);
    expect(findElement(back, id)?.onStage).toBe(true);
    expect(missingElements(back, "prop")).toEqual([]);
  });
});

describe("removeCue (#249)", () => {
  const track = {
    id: "track-movement-el-1",
    kind: "movement" as const,
    subjectId: "el-1",
    label: "DORANTE",
    color: "#3b82f6",
    cues: [
      {
        id: "cue-1",
        trackId: "track-movement-el-1",
        startMs: 0,
        durationMs: 2000,
        kind: "movement" as const,
        editable: true,
      },
      {
        id: "cue-2",
        trackId: "track-movement-el-1",
        startMs: 5000,
        durationMs: 1000,
        kind: "movement" as const,
        editable: true,
      },
    ],
  };

  it("removes the cue and keeps the track when other cues remain", () => {
    const state = { ...createEmptyStagePlanState("p"), tracks: [track] };
    const next = removeCue(state, "cue-1");
    expect(next.tracks).toHaveLength(1);
    expect(next.tracks![0].cues.map((c) => c.id)).toEqual(["cue-2"]);
  });

  it("drops the track when its last cue is removed", () => {
    const state = {
      ...createEmptyStagePlanState("p"),
      tracks: [{ ...track, cues: [track.cues[0]] }],
    };
    const next = removeCue(state, "cue-1");
    expect(next.tracks).toEqual([]);
  });
});

describe("openings (#330)", () => {
  it("adds an opening with default width per kind and rounds offsets", () => {
    let state = createEmptyStagePlanState("Test");
    state = addOpening(state, "door", "wall-back", 1234.6);
    state = addOpening(state, "window", "wall-left", 500);
    const openings = openingsOf(state);
    expect(openings).toHaveLength(2);
    expect(openings[0].kind).toBe("door");
    expect(openings[0].widthMm).toBe(900);
    expect(openings[0].offsetMm).toBe(1235);
    expect(openings[0].wallId).toBe("wall-back");
    expect(openings[1].widthMm).toBe(1200);
    expect(openings[0].id).not.toBe(openings[1].id);
  });

  it("updates and removes openings", () => {
    let state = addOpening(createEmptyStagePlanState("Test"), "door", "wall-back", 1000);
    const id = openingsOf(state)[0].id;
    state = updateOpening(state, id, { offsetMm: 2000.4, wallId: "wall-left" });
    expect(openingsOf(state)[0].offsetMm).toBe(2000);
    expect(openingsOf(state)[0].wallId).toBe("wall-left");
    state = removeOpening(state, id);
    expect(openingsOf(state)).toHaveLength(0);
    // older plans without the field still work
    expect(openingsOf(createEmptyStagePlanState("Test"))).toEqual([]);
  });

  it("clamps the opening span to the host wall", () => {
    const state = createEmptyStagePlanState("Test");
    const wall = state.plan.floorplan.walls.find((w) => w.id === "wall-back")!;
    const len = wallLengthMm(wall);
    const wide = { id: "o1", kind: "door" as const, wallId: wall.id, offsetMm: 50, widthMm: 900 };
    expect(openingSpanMm(wall, wide)).toEqual({ startMm: 0, endMm: 900 });
    const atEnd = { ...wide, offsetMm: len - 10 };
    expect(openingSpanMm(wall, atEnd)).toEqual({ startMm: len - 900, endMm: len });
    const middle = { ...wide, offsetMm: len / 2 };
    expect(openingSpanMm(wall, middle)).toEqual({ startMm: len / 2 - 450, endMm: len / 2 + 450 });
  });

  it("snaps a point to the nearest wall with the offset clamped to fit the opening", () => {
    const state = createEmptyStagePlanState("Test");
    // near the back wall (y=50), closer to it than any other wall
    const snap = resolveWallSnap(state.plan.floorplan.walls, { x: 3500, y: 200 }, 900);
    expect(snap?.wallId).toBe("wall-back");
    expect(snap?.offsetMm).toBe(3450); // wall-back runs from x=50, so offset = x - 50
    // past the back wall's end the right wall is nearer: the snap hops to it
    // and clamps so the 900mm opening stays fully on that wall
    const end = resolveWallSnap(state.plan.floorplan.walls, { x: 7200, y: 200 }, 900);
    expect(end?.wallId).toBe("wall-right");
    expect(end?.offsetMm).toBe(450);
    // far from every wall: null
    expect(resolveWallSnap(state.plan.floorplan.walls, { x: 3500, y: 3000 }, 900, 400)).toBeNull();
  });

  it("hops across connected walls at corners when dragging (nearest wall wins)", () => {
    const state = createEmptyStagePlanState("Test");
    // corner where wall-back (y=50) meets wall-right (x=6950): a point just
    // past the corner is nearer to wall-right than to wall-back
    const hop = resolveWallSnap(state.plan.floorplan.walls, { x: 7000, y: 300 }, 900);
    expect(hop?.wallId).toBe("wall-right");
    // and back again on the other side of the corner
    const back = resolveWallSnap(state.plan.floorplan.walls, { x: 6900, y: 100 }, 900);
    expect(back?.wallId).toBe("wall-back");
  });
});

describe("wallDrawSegments (#330 openings 2D)", () => {
  const state = createEmptyStagePlanState("Test");
  const wall = state.plan.floorplan.walls.find((w) => w.id === "wall-back")!;

  it("splits a wall around a door span, shortening solid ends by the cap", () => {
    const segments = wallDrawSegments(
      wall,
      [{ id: "o1", kind: "door", wallId: "wall-back", offsetMm: 3450, widthMm: 900 }],
      50,
    );
    // wall-back runs x 50→6950 at y=50; door span is x 3050→3950
    expect(segments).toHaveLength(3);
    expect(segments[0]).toMatchObject({ kind: "solid" });
    expect(segments[0].a).toEqual({ x: 50, y: 50 });
    expect(segments[0].b.x).toBeCloseTo(3000, 6);
    expect(segments[1]).toMatchObject({ kind: "opening" });
    expect(segments[1].a.x).toBeCloseTo(3050, 6);
    expect(segments[1].b.x).toBeCloseTo(3950, 6);
    expect(segments[2]).toMatchObject({ kind: "solid" });
    expect(segments[2].a.x).toBeCloseTo(4000, 6);
    expect(segments[2].b).toEqual({ x: 6950, y: 50 });
  });

  it("returns a single solid segment when the wall has no opening", () => {
    const segments = wallDrawSegments(wall, []);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: "solid" });
  });
});

describe("openingAtPoint (#330 openings hit-test)", () => {
  const state = createEmptyStagePlanState("Test");
  const walls = state.plan.floorplan.walls;
  const openings = [
    { id: "o1", kind: "door" as const, wallId: "wall-back", offsetMm: 3450, widthMm: 900 },
  ];

  it("hits inside the span near the wall and misses outside it", () => {
    // door span on wall-back (y=50): x 3050→3950
    expect(openingAtPoint(walls, openings, { x: 3500, y: 120 }, 150)?.id).toBe("o1");
    expect(openingAtPoint(walls, openings, { x: 3500, y: 400 }, 150)).toBeNull();
    expect(openingAtPoint(walls, openings, { x: 2000, y: 120 }, 150)).toBeNull();
  });

  it("ignores openings whose host wall no longer exists", () => {
    const orphan = [{ id: "o2", kind: "door" as const, wallId: "gone", offsetMm: 0, widthMm: 900 }];
    expect(openingAtPoint(walls, orphan, { x: 3500, y: 120 }, 150)).toBeNull();
  });
});

describe("sceneBoundsMm (#360)", () => {
  /** empty plan (no default floorplan) for deterministic bounds */
  function emptyPlan() {
    const state = createEmptyStagePlanState("Test");
    state.plan.floorplan = { version: 1, walls: [], areas: [], objects: [] };
    return state;
  }

  it("returns the plan rectangle when nothing overflows it", () => {
    expect(sceneBoundsMm(emptyPlan())).toEqual({ minX: 0, minY: 0, maxX: 7000, maxY: 7000 });
  });

  it("includes walls outside the plan dimensions, thickness included", () => {
    const state = emptyPlan();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: -500, y: 1000 }, b: { x: -500, y: 3000 }, thickness: 100 },
    ];
    expect(sceneBoundsMm(state)).toEqual({ minX: -550, minY: 0, maxX: 7000, maxY: 7000 });
  });

  it("includes floorplan objects outside the plan, rotation-aware", () => {
    const state = emptyPlan();
    state.plan.floorplan.objects = [
      {
        id: "s1",
        kind: "seat",
        xMm: 8000,
        yMm: 1000,
        widthMm: 400,
        heightMm: 200,
        rotationDeg: 90,
      },
    ];
    // 90° around (8000,1000): corners (8000,1000), (8000,1400), (7800,1400), (7800,1000)
    expect(sceneBoundsMm(state)).toEqual({ minX: 0, minY: 0, maxX: 8000, maxY: 7000 });
  });

  it("includes placed elements outside the plan with their configuration footprint", () => {
    const cfg = createConfiguration({
      name: "Big table",
      visualId: "prop-table",
      widthMm: 2000,
      heightMm: 1000,
    });
    const state = createProp(emptyPlan(), "Table", 250, cfg, { xMm: 9000, yMm: 9000 });
    // center (9000,9000), half extents 1000/500
    expect(sceneBoundsMm(state)).toEqual({ minX: 0, minY: 0, maxX: 10000, maxY: 9500 });
  });

  it("accounts for element rotation around the center pose", () => {
    const cfg = createConfiguration({
      name: "Table",
      visualId: "prop-table",
      widthMm: 800,
      heightMm: 600,
    });
    const state = createProp(emptyPlan(), "Table", 250, cfg, { xMm: 9000, yMm: 9000 });
    const rotated = {
      ...state,
      elements: state.elements.map((e) => ({ ...e, rotationDeg: 90 })),
    };
    // 90°: half extents swap -> x 8700..9300, y 8600..9400
    expect(sceneBoundsMm(rotated)).toEqual({ minX: 0, minY: 0, maxX: 9300, maxY: 9400 });
  });

  it("excludes off-stage elements", () => {
    const state = createProp(emptyPlan(), "Table", 250, undefined, { xMm: 9000, yMm: 9000 });
    const offStage = {
      ...state,
      elements: state.elements.map((e) => ({ ...e, onStage: false })),
    };
    expect(sceneBoundsMm(offStage)).toEqual({ minX: 0, minY: 0, maxX: 7000, maxY: 7000 });
  });
});
