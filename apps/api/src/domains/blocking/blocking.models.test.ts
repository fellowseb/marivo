import { describe, it, expect } from "vitest";
import {
  ElementConfigurationSchema,
  StageElementSchema,
  StagePlanStateSchema,
} from "./blocking.models.ts";

const baseElement = {
  id: "prop-1",
  kind: "prop" as const,
  label: "Table",
  parentId: null,
  xMm: 1000,
  yMm: 2000,
  layer: "props" as const,
};

describe("ElementConfigurationSchema (#238)", () => {
  it("accepts a full configuration", () => {
    const res = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "TABLE DÉPLIÉE",
      description: "open table",
      visualId: "prop-table",
      color: "#8b5a2b",
      widthMm: 3000,
      heightMm: 1000,
    });
    expect(res.success).toBe(true);
  });

  it("rejects non-integer or negative dimensions", () => {
    const res = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "Bad",
      visualId: "prop-rect",
      widthMm: 100.5,
      heightMm: -10,
    });
    expect(res.success).toBe(false);
  });

  it("accepts optional catalog params and still parses configurations without them (#247)", () => {
    const withParams = ElementConfigurationSchema.safeParse({
      id: "cfg-1",
      name: "Chair",
      visualId: "prop-chair",
      color: "#92400e",
      widthMm: 600,
      heightMm: 600,
      params: { fabric: "#b91c1c" },
    });
    expect(withParams.success).toBe(true);
    if (withParams.success) expect(withParams.data.params?.fabric).toBe("#b91c1c");

    const without = ElementConfigurationSchema.safeParse({
      id: "cfg-2",
      name: "Table",
      visualId: "prop-table",
      widthMm: 3000,
      heightMm: 1000,
    });
    expect(without.success).toBe(true);
    if (without.success) expect(without.data.params).toBeUndefined();
  });
});

describe("StageElementSchema configurations (#238)", () => {
  it("still parses legacy elements without configurations (pre-#238 rows)", () => {
    const res = StageElementSchema.safeParse(baseElement);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.configurations).toBeUndefined();
      expect(res.data.activeConfigurationId).toBeUndefined();
    }
  });

  it("parses an element with configurations and an active configuration id", () => {
    const res = StageElementSchema.safeParse({
      ...baseElement,
      configurations: [
        {
          id: "cfg-a",
          name: "TABLE DÉPLIÉE",
          visualId: "prop-table",
          widthMm: 3000,
          heightMm: 1000,
        },
        {
          id: "cfg-b",
          name: "TABLE REPLIÉE",
          visualId: "prop-table-folded",
          widthMm: 1000,
          heightMm: 1000,
        },
      ],
      activeConfigurationId: "cfg-b",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.configurations).toHaveLength(2);
      expect(res.data.activeConfigurationId).toBe("cfg-b");
    }
  });

  it("parses the onStage flag and defaults to absent (on stage) for legacy rows", () => {
    const off = StageElementSchema.safeParse({ ...baseElement, onStage: false });
    expect(off.success).toBe(true);
    if (off.success) expect(off.data.onStage).toBe(false);
    const legacy = StageElementSchema.safeParse(baseElement);
    expect(legacy.success).toBe(true);
    if (legacy.success) expect(legacy.data.onStage).toBeUndefined();
  });

  it("rejects an element whose configuration is invalid", () => {
    const res = StageElementSchema.safeParse({
      ...baseElement,
      configurations: [
        { id: "cfg-a", name: "", visualId: "prop-table", widthMm: 3000, heightMm: 1000 },
      ],
    });
    expect(res.success).toBe(false);
  });
});

describe("StagePlanStateSchema tracks (#249)", () => {
  it("accepts a movement track with cues and still parses plans without tracks", () => {
    const withTracks = StagePlanStateSchema.safeParse({
      schemaVersion: 2,
      plan: {
        name: "Blocking",
        dimensionsMm: { width: 7000, height: 7000 },
        floorplan: { version: 1, walls: [], areas: [], objects: [] },
      },
      elements: [],
      tracks: [
        {
          id: "track-movement-el-1",
          kind: "movement",
          subjectId: "el-1",
          label: "DORANTE",
          color: "#3b82f6",
          cues: [
            {
              id: "cue-1",
              trackId: "track-movement-el-1",
              startMs: 1000,
              durationMs: 2000,
              kind: "movement",
              data: {
                elementId: "el-1",
                from: { xMm: 1000, yMm: 2000, rotationDeg: 0 },
                to: { xMm: 3000, yMm: 2000, rotationDeg: 0 },
              },
              editable: true,
            },
          ],
        },
      ],
    });
    expect(withTracks.success).toBe(true);
    if (withTracks.success) expect(withTracks.data.tracks?.[0].cues).toHaveLength(1);

    const legacy = StagePlanStateSchema.safeParse({
      schemaVersion: 2,
      plan: {
        name: "Blocking",
        dimensionsMm: { width: 7000, height: 7000 },
        floorplan: { version: 1, walls: [], areas: [], objects: [] },
      },
      elements: [],
    });
    expect(legacy.success).toBe(true);
    if (legacy.success) expect(legacy.data.tracks).toBeUndefined();
  });
});

describe("StagePlanStateSchema lineTimings (#211)", () => {
  const base = {
    schemaVersion: 2,
    plan: {
      name: "Blocking",
      dimensionsMm: { width: 7000, height: 7000 },
      floorplan: { version: 1, walls: [], areas: [], objects: [] },
    },
    elements: [],
  };

  it("accepts per-line timing overrides and still parses plans without them", () => {
    const withTimings = StagePlanStateSchema.safeParse({
      ...base,
      lineTimings: {
        "line-1": { timingSource: "manual", startMs: 1000, durationMs: 2500 },
        "line-2": { timingSource: "wpm" },
      },
    });
    expect(withTimings.success).toBe(true);
    if (withTimings.success) {
      expect(withTimings.data.lineTimings?.["line-1"].timingSource).toBe("manual");
    }

    const legacy = StagePlanStateSchema.safeParse(base);
    expect(legacy.success).toBe(true);
    if (legacy.success) expect(legacy.data.lineTimings).toBeUndefined();
  });

  it("rejects non-integer ms and unknown timing sources", () => {
    const bad = StagePlanStateSchema.safeParse({
      ...base,
      lineTimings: { "line-1": { timingSource: "manual", startMs: 1.5 } },
    });
    expect(bad.success).toBe(false);
    const badSource = StagePlanStateSchema.safeParse({
      ...base,
      lineTimings: { "line-1": { timingSource: "audio" } },
    });
    expect(badSource.success).toBe(false);
  });
});

describe("StagePlanStateSchema zones (#352)", () => {
  const baseState = {
    schemaVersion: 2 as const,
    plan: {
      name: "Blocking",
      dimensionsMm: { width: 7000, height: 7000 },
      floorplan: { version: 1 as const, walls: [], areas: [], objects: [] },
    },
    elements: [],
  };

  it("accepts zones and still parses plans without them", () => {
    expect(StagePlanStateSchema.safeParse(baseState).success).toBe(true);
    const withZones = StagePlanStateSchema.safeParse({
      ...baseState,
      zones: [
        {
          id: "grid-dsl",
          name: "Downstage left",
          shorthand: "DSL",
          frName: "avant-scène cour",
          code: "A-CO",
          number: 1,
          kind: "grid",
          rect: { xMm: 4667, yMm: 3333, widthMm: 2333, heightMm: 1667 },
        },
        {
          id: "zone-balcony",
          name: "Balcony",
          kind: "functional",
          rect: { xMm: 0, yMm: 0, widthMm: 3000, heightMm: 1500 },
          color: "#f59e0b",
        },
      ],
    });
    expect(withZones.success).toBe(true);
  });

  it("rejects invalid zones (non-positive rect dimension, unknown kind)", () => {
    const badRect = StagePlanStateSchema.safeParse({
      ...baseState,
      zones: [
        {
          id: "z",
          name: "Bad",
          kind: "custom",
          rect: { xMm: 0, yMm: 0, widthMm: 0, heightMm: 100 },
        },
      ],
    });
    expect(badRect.success).toBe(false);
    const badKind = StagePlanStateSchema.safeParse({
      ...baseState,
      zones: [
        {
          id: "z",
          name: "Bad",
          kind: "weird",
          rect: { xMm: 0, yMm: 0, widthMm: 100, heightMm: 100 },
        },
      ],
    });
    expect(badKind.success).toBe(false);
  });
});
