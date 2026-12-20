import { describe, it, expect } from "vitest";
import { vec } from "./geometry.ts";
import { Floorplan } from "./floorplan.ts";
import { History, FloorplanHistory } from "./history.ts";

describe("History", () => {
  it("pushes, undoes and redoes states", () => {
    const history = new History(0);
    expect(history.current).toBe(0);
    expect(history.canUndo).toBe(false);
    expect(history.undo()).toBeNull();

    history.push(1);
    history.push(2);
    expect(history.current).toBe(2);
    expect(history.canUndo).toBe(true);

    expect(history.undo()).toBe(1);
    expect(history.undo()).toBe(0);
    expect(history.undo()).toBeNull();
    expect(history.canRedo).toBe(true);

    expect(history.redo()).toBe(1);
    expect(history.redo()).toBe(2);
    expect(history.redo()).toBeNull();
  });

  it("clears the redo stack on push", () => {
    const history = new History(0);
    history.push(1);
    history.undo();
    history.push(5);
    expect(history.canRedo).toBe(false);
    expect(history.redo()).toBeNull();
  });

  it("drops the oldest entries beyond the limit", () => {
    const history = new History(0, 2);
    history.push(1);
    history.push(2);
    history.push(3);
    expect(history.undo()).toBe(2);
    expect(history.undo()).toBe(1);
    expect(history.undo()).toBeNull();
  });

  it("clears both stacks", () => {
    const history = new History(0);
    history.push(1);
    history.undo();
    history.clear();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.current).toBe(0);
  });
});

describe("FloorplanHistory", () => {
  function makeHistory() {
    let counter = 0;
    const floorplan = new Floorplan({
      epsilon: 1e-6,
      generateId: () => `id-${counter++}`,
    });
    return new FloorplanHistory(floorplan);
  }

  function addRect(floorplan: Floorplan) {
    floorplan.addWall(vec(0, 0), vec(1000, 0), { id: "bottom" });
    floorplan.addWall(vec(1000, 0), vec(1000, 1000), { id: "right" });
    floorplan.addWall(vec(1000, 1000), vec(0, 1000), { id: "top" });
    floorplan.addWall(vec(0, 1000), vec(0, 0), { id: "left" });
  }

  it("undoes and redoes floorplan mutations with stable identities", () => {
    const history = makeHistory();
    const { floorplan } = history;
    addRect(floorplan);
    history.record();
    const roomId = floorplan.getRooms()[0].id;

    floorplan.dragVertex(vec(1000, 1000), vec(2000, 1000));
    history.record();
    expect(floorplan.getRooms()[0].area).toBeCloseTo(1_500_000);

    expect(history.undo()).toBe(true);
    expect(floorplan.getRooms()).toHaveLength(1);
    expect(floorplan.getRooms()[0].id).toBe(roomId);
    expect(floorplan.getRooms()[0].area).toBeCloseTo(1_000_000);
    expect(floorplan.getWall("right")?.b).toEqual(vec(1000, 1000));

    expect(history.redo()).toBe(true);
    expect(floorplan.getRooms()[0].area).toBeCloseTo(1_500_000);
    expect(floorplan.getRooms()[0].id).toBe(roomId);
  });

  it("reports null-steps as false", () => {
    const history = makeHistory();
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(false);
  });

  it("undoes a wall deletion", () => {
    const history = makeHistory();
    const { floorplan } = history;
    addRect(floorplan);
    history.record();

    floorplan.deleteWall("top");
    history.record();
    expect(floorplan.getRooms()).toHaveLength(0);

    expect(history.undo()).toBe(true);
    expect(floorplan.getWalls()).toHaveLength(4);
    expect(floorplan.getRooms()).toHaveLength(1);
  });
});

describe("FloorplanHistory payloads", () => {
  it("undoes and redoes wall and room payloads", () => {
    const floorplan = new Floorplan({ epsilon: 1e-6 });
    floorplan.addWall(vec(0, 0), vec(1000, 0), { id: "bottom" });
    floorplan.addWall(vec(1000, 0), vec(1000, 1000), { id: "right" });
    floorplan.addWall(vec(1000, 1000), vec(0, 1000), { id: "top" });
    floorplan.addWall(vec(0, 1000), vec(0, 0), { id: "left" });
    const history = new FloorplanHistory(floorplan);
    const roomId = floorplan.getRooms()[0].id;
    floorplan.setWallData("bottom", { semantics: { type: "door" } });
    floorplan.setRoomData(roomId, { floorMaterial: "parquet" });
    history.record();

    floorplan.setWallData("bottom", { semantics: { type: "window" } });
    floorplan.setRoomData(roomId, { floorMaterial: "concrete" });
    history.record();

    expect(history.undo()).toBe(true);
    expect(floorplan.getWall("bottom")?.data).toEqual({ semantics: { type: "door" } });
    expect(floorplan.getRooms()[0].id).toBe(roomId);
    expect(floorplan.getRooms()[0].data).toEqual({ floorMaterial: "parquet" });

    expect(history.redo()).toBe(true);
    expect(floorplan.getWall("bottom")?.data).toEqual({ semantics: { type: "window" } });
    expect(floorplan.getRooms()[0].data).toEqual({ floorMaterial: "concrete" });
  });
});
