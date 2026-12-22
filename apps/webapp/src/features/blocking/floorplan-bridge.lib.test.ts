import { describe, expect, it } from "vitest";
import { vec } from "@marivo/floorplan";
import {
  FLOOR_MATERIALS,
  FloorplanEditorHistory,
  floorMaterialColor,
  fromPackageFloorplan,
  makeSeatObject,
  areaAtPoint,
  toPackageFloorplan,
  vertexNear,
  wallEndpointAtLength,
  wallMidpoint,
} from "./floorplan-bridge.lib";
import { createDefaultFloorplan, createEmptyStagePlanState } from "./stage-state.lib";
import type { PlanObject, StageZone } from "./stage-plan.models";

describe("floorplan bridge (#330)", () => {
  it("round-trips persisted floorplan -> package -> persisted, keeping identities and payloads", () => {
    const persisted = createDefaultFloorplan({ width: 7000, height: 7000 });
    persisted.walls[0].data = {
      semantics: { type: "curtain", open: true },
      style: { role: "stageFront" },
    };
    const fp = toPackageFloorplan(persisted);

    // The default plan derives exactly one area: the stage, bounded by
    // the wall center-lines (inset by half a thickness on each side).
    const areas = fp.getRooms();
    expect(areas).toHaveLength(1);
    expect(areas[0].area).toBeCloseTo(6900 * 4950, -3);
    // the default plan's stage area payload re-matches by boundary walls (#356)
    expect(areas[0].data?.isStage).toBe(true);
    expect(areas[0].data?.frontWallId).toBe("stage-front");

    fp.setRoomData(areas[0].id, { name: "Stage", floorMaterial: "parquet" });
    const back = fromPackageFloorplan(fp, persisted.objects);
    expect(back.walls.map((w) => w.id).sort()).toEqual(persisted.walls.map((w) => w.id).sort());
    expect(back.walls[0].data).toEqual({
      semantics: { type: "curtain", open: true },
      style: { role: "stageFront" },
    });
    expect(back.areas).toHaveLength(1);
    expect(back.areas[0].id).toBe(areas[0].id);
    expect(back.areas[0].data).toEqual({ name: "Stage", floorMaterial: "parquet" });
    expect(back.objects).toBe(persisted.objects); // objects pass through untouched
  });

  it("derives areas from walls: drawing a divider splits the stage area in two", () => {
    const fp = toPackageFloorplan(createDefaultFloorplan({ width: 7000, height: 7000 }));
    const stageArea = fp.getRooms()[0];
    fp.setRoomData(stageArea.id, { floorMaterial: "parquet" });
    fp.addWall(vec(3500, 50), vec(3500, 5000), {
      thickness: 100,
      data: { semantics: { type: "wall" } },
    });
    const areas = fp.getRooms();
    expect(areas).toHaveLength(2);
    // Exactly one successor keeps the original area id and its payload.
    const withPayload = areas.filter((r) => r.data !== undefined);
    expect(withPayload).toHaveLength(1);
    expect(withPayload[0].id).toBe(stageArea.id);
  });

  it("areaAtPoint hits the stage area and misses the audience strip", () => {
    const fp = toPackageFloorplan(createDefaultFloorplan({ width: 7000, height: 7000 }));
    expect(areaAtPoint(fp, vec(3500, 2500))?.id).toBe(fp.getRooms()[0].id);
    expect(areaAtPoint(fp, vec(3500, 6000))).toBeNull(); // audience strip: no area
  });

  it("vertexNear snaps to the closest wall endpoint within tolerance", () => {
    const fp = toPackageFloorplan(createDefaultFloorplan({ width: 7000, height: 7000 }));
    expect(vertexNear(fp, vec(60, 60), 150)).toEqual(vec(50, 50));
    expect(vertexNear(fp, vec(3000, 3000), 150)).toBeNull();
  });

  it("wallMidpoint returns the center of a wall", () => {
    const fp = toPackageFloorplan(createDefaultFloorplan({ width: 7000, height: 7000 }));
    const back = fp.getWall("wall-back")!;
    expect(wallMidpoint(back)).toEqual(vec(3500, 50));
  });

  it("makeSeatObject centers a seat on the clicked point", () => {
    const seat = makeSeatObject("s1", vec(1000, 6000));
    expect(seat).toMatchObject({ id: "s1", kind: "seat" });
    expect(seat.xMm + seat.widthMm / 2).toBe(1000);
    expect(seat.yMm + seat.heightMm / 2).toBe(6000);
  });

  it("floorMaterialColor resolves catalog ids and unknown ids", () => {
    expect(floorMaterialColor(FLOOR_MATERIALS[0].id)).toBe(FLOOR_MATERIALS[0].color);
    expect(floorMaterialColor("nope")).toBeNull();
    expect(floorMaterialColor(undefined)).toBeNull();
  });
});

describe("FloorplanEditorHistory (#330)", () => {
  function makeEditor() {
    const state = createEmptyStagePlanState("Test");
    const fp = toPackageFloorplan(state.plan.floorplan);
    let objects: PlanObject[] = [...state.plan.floorplan.objects];
    const history = new FloorplanEditorHistory(
      fp,
      () => objects,
      (next) => {
        objects = next;
      },
    );
    return {
      fp,
      history,
      getObjects: () => objects,
      setObjects: (next: PlanObject[]) => {
        objects = next;
      },
    };
  }

  it("undoes and redoes wall mutations and object changes together", () => {
    const { fp, history, getObjects, setObjects } = makeEditor();
    const wallCount = fp.getWalls().length;
    const objectCount = getObjects().length;

    fp.addWall(vec(1000, 1000), vec(2000, 1000), {
      thickness: 100,
      data: { semantics: { type: "wall" } },
    });
    // the editor mutates its objects state, then records
    setObjects([...getObjects(), makeSeatObject("extra", vec(500, 6000))]);
    history.record();
    expect(fp.getWalls().length).toBe(wallCount + 1);
    expect(getObjects().length).toBe(objectCount + 1);

    expect(history.undo()).toBe(true);
    expect(fp.getWalls().length).toBe(wallCount);
    expect(getObjects().length).toBe(objectCount);

    expect(history.redo()).toBe(true);
    expect(fp.getWalls().length).toBe(wallCount + 1);
    expect(getObjects().length).toBe(objectCount + 1);
  });

  it("reports canUndo/canRedo and no-ops at the stack ends", () => {
    const { history } = makeEditor();
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(false);
  });

  it("snapshots and restores zones together with walls and objects (#352)", () => {
    const state = createEmptyStagePlanState("Test");
    const fp = toPackageFloorplan(state.plan.floorplan);
    let objects: PlanObject[] = [...state.plan.floorplan.objects];
    let zones: StageZone[] = [];
    const history = new FloorplanEditorHistory(
      fp,
      () => objects,
      (next) => {
        objects = next;
      },
      () => [],
      () => {},
      () => zones,
      (next) => {
        zones = next;
      },
    );
    const zone: StageZone = {
      id: "zone-1",
      name: "Balcony",
      kind: "functional",
      rect: { xMm: 100, yMm: 200, widthMm: 1000, heightMm: 500 },
    };
    zones = [zone];
    history.record();
    expect(zones).toHaveLength(1);

    expect(history.undo()).toBe(true);
    expect(zones).toHaveLength(0);

    expect(history.redo()).toBe(true);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toEqual(zone);
    // restoring deep-copies: mutating the restored rect must not corrupt the snapshot
    zones[0].rect.xMm = 9999;
    expect(history.redo()).toBe(false);
    history.undo();
    history.redo();
    expect(zones[0].rect.xMm).toBe(100);
  });
});

describe("wallEndpointAtLength (#339)", () => {
  it("stretches a horizontal wall keeping endpoint a fixed", () => {
    const wall = { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } };
    expect(wallEndpointAtLength(wall, 6000)).toEqual({ x: 6000, y: 0 });
    expect(wallEndpointAtLength(wall, 2500)).toEqual({ x: 2500, y: 0 });
  });

  it("follows the wall direction for diagonal walls", () => {
    // 3-4-5 triangle: length 5000
    const wall = { a: { x: 0, y: 0 }, b: { x: 3000, y: 4000 } };
    expect(wallEndpointAtLength(wall, 2500)).toEqual({ x: 1500, y: 2000 });
    expect(wallEndpointAtLength(wall, 10000)).toEqual({ x: 6000, y: 8000 });
  });

  it("rounds to integer millimeters and handles degenerate walls", () => {
    const wall = { a: { x: 100, y: 100 }, b: { x: 400, y: 100 } };
    expect(wallEndpointAtLength(wall, 333)).toEqual({ x: 433, y: 100 });
    const degenerate = { a: { x: 5, y: 5 }, b: { x: 5, y: 5 } };
    expect(wallEndpointAtLength(degenerate, 1000)).toEqual({ x: 5, y: 5 });
  });
});
