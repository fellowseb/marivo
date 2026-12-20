import { describe, it, expect } from "vitest";
import { vec, dist } from "./geometry.ts";
import { Floorplan, type FloorplanOptions } from "./floorplan.ts";

function makeFloorplan(options: FloorplanOptions = {}): {
  floorplan: Floorplan;
  generatedIds: () => string[];
} {
  let counter = 0;
  const generated: string[] = [];
  const floorplan = new Floorplan({
    epsilon: 1e-6,
    generateId: () => {
      const id = `generated-${counter++}`;
      generated.push(id);
      return id;
    },
    ...options,
  });
  return { floorplan, generatedIds: () => generated };
}

/** Draw a rectangular room; returns the floorplan for chaining. */
function addRect(
  floorplan: Floorplan,
  x: number,
  y: number,
  w: number,
  h: number,
  idPrefix: string,
  thickness = 100,
) {
  floorplan.addWall(vec(x, y), vec(x + w, y), { id: `${idPrefix}-bottom`, thickness });
  floorplan.addWall(vec(x + w, y), vec(x + w, y + h), { id: `${idPrefix}-right`, thickness });
  floorplan.addWall(vec(x + w, y + h), vec(x, y + h), { id: `${idPrefix}-top`, thickness });
  floorplan.addWall(vec(x, y + h), vec(x, y), { id: `${idPrefix}-left`, thickness });
}

describe("Floorplan.addWall", () => {
  it("creates walls with default and explicit properties", () => {
    const { floorplan } = makeFloorplan({ defaultThickness: 120, defaultHeight: 2500 });
    floorplan.addWall(vec(0, 0), vec(1000, 0), { id: "w1" });
    floorplan.addWall(vec(0, 0), vec(0, 1000), { id: "w2", thickness: 200 });
    const w1 = floorplan.getWall("w1");
    const w2 = floorplan.getWall("w2");
    expect(w1?.thickness).toBe(120);
    expect(w1?.height).toBe(2500);
    expect(w2?.thickness).toBe(200);
  });

  it("returns null for degenerate walls", () => {
    const { floorplan } = makeFloorplan({ epsilon: 1 });
    expect(floorplan.addWall(vec(0, 0), vec(0.5, 0))).toBeNull();
  });

  it("welds connected endpoints within epsilon", () => {
    const { floorplan } = makeFloorplan({ epsilon: 1 });
    floorplan.addWall(vec(0, 0), vec(1000, 0), { id: "w1" });
    floorplan.addWall(vec(1000.5, 0.2), vec(1000, 1000), { id: "w2" });
    expect(floorplan.getWalls()).toHaveLength(2);
    const w1 = floorplan.getWall("w1");
    const w2 = floorplan.getWall("w2");
    expect(dist(w1!.b, w2!.a)).toBe(0);
  });

  it("splits walls that cross", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(1000, 0), { id: "horizontal" });
    floorplan.addWall(vec(500, -500), vec(500, 500), { id: "vertical" });
    expect(floorplan.getWalls()).toHaveLength(4);
    // The longest half of each crossed wall keeps its id.
    expect(floorplan.getWall("horizontal")).toBeDefined();
    expect(floorplan.getWall("vertical")).toBeDefined();
  });

  it("merges collinear continuations with equal thickness", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(500, 0), { id: "w1", thickness: 100 });
    floorplan.addWall(vec(500, 0), vec(1000, 0), { id: "w2", thickness: 100 });
    expect(floorplan.getWalls()).toHaveLength(1);
    expect(floorplan.getWall("w1")).toBeDefined();
  });

  it("does not merge collinear walls with different thickness", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(500, 0), { id: "w1", thickness: 100 });
    floorplan.addWall(vec(500, 0), vec(1000, 0), { id: "w2", thickness: 200 });
    expect(floorplan.getWalls()).toHaveLength(2);
  });
});

describe("Floorplan rooms", () => {
  it("derives a room from four walls", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
    expect(rooms[0].wallIds.sort()).toEqual(["r-bottom", "r-left", "r-right", "r-top"]);
    expect(rooms[0].centroid.x).toBeCloseTo(500);
    expect(rooms[0].centroid.y).toBeCloseTo(500);
  });

  it("derives two rooms sharing a wall", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider" });
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(2);
    const areas = rooms.map((r) => r.area).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(500_000);
    expect(areas[1]).toBeCloseTo(500_000);
    for (const room of rooms) {
      expect(room.wallIds).toContain("divider");
    }
  });

  it("keeps the room id when a corner is stretched", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    expect(floorplan.dragVertex(vec(1000, 1000), vec(1400, 1000))).toBe(true);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    // Trapezoid (0,0) (1000,0) (1400,1000) (0,1000).
    expect(rooms[0].area).toBeCloseTo(1_200_000);
  });

  it("returns false when dragging empty space", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    expect(floorplan.dragVertex(vec(5000, 5000), vec(6000, 6000))).toBe(false);
  });

  it("merges two rooms when their shared wall is deleted", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider" });
    const roomIds = floorplan.getRooms().map((r) => r.id);
    expect(floorplan.deleteWall("divider")).toBe(true);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
    expect(roomIds).toContain(rooms[0].id);
    // Collinear halves of the bottom and top walls heal-merged.
    expect(floorplan.getWalls()).toHaveLength(4);
  });

  it("removes the room when a boundary wall is deleted", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.deleteWall("r-top");
    expect(floorplan.getRooms()).toHaveLength(0);
  });

  it("resizes both rooms when the shared wall is translated", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider" });
    expect(floorplan.translateWall("divider", vec(200, 0))).toBe(true);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(2);
    const areas = rooms.map((r) => r.area).sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(300_000);
    expect(areas[1]).toBeCloseTo(700_000);
    // The bottom and top walls stretched along with the divider endpoints.
    expect(floorplan.getWalls()).toHaveLength(7);
  });
});

describe("Floorplan.splitWall", () => {
  it("splits a wall, the longer half keeping the id and properties", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const halves = floorplan.splitWall("r-bottom", vec(800, 0));
    expect(halves).not.toBeNull();
    const [first, second] = halves!;
    expect(first.thickness).toBe(100);
    expect(second.thickness).toBe(100);
    const long = dist(first.a, first.b) > dist(second.a, second.b) ? first : second;
    const short = long === first ? second : first;
    expect(long.id).toBe("r-bottom");
    expect(short.id).not.toBe("r-bottom");
    expect(dist(long.a, long.b)).toBeCloseTo(800);
    expect(dist(short.a, short.b)).toBeCloseTo(200);
  });

  it("preserves the split against later resolves", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.splitWall("r-bottom", vec(500, 0));
    expect(floorplan.getWalls()).toHaveLength(5);
    // A no-op drag elsewhere triggers a resolve; the split must survive.
    floorplan.dragVertex(vec(0, 0), vec(0, 0));
    expect(floorplan.getWalls()).toHaveLength(5);
    expect(floorplan.getRooms()).toHaveLength(1);
  });

  it("returns null when the point is not on the wall interior", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    expect(floorplan.splitWall("r-bottom", vec(500, 500))).toBeNull();
    expect(floorplan.splitWall("r-bottom", vec(0, 0))).toBeNull();
    expect(floorplan.splitWall("unknown", vec(500, 0))).toBeNull();
  });

  it("keeps the room intact when a boundary wall is split", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    floorplan.splitWall("r-bottom", vec(500, 0));
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
    expect(rooms[0].wallIds).toHaveLength(5);
  });
});

describe("Floorplan hit-testing", () => {
  it("finds vertices and walls near a point", () => {
    const { floorplan } = makeFloorplan({ epsilon: 1 });
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    expect(floorplan.vertexAt(vec(1000.5, 0.2))).toEqual(vec(1000, 0));
    expect(floorplan.vertexAt(vec(5000, 5000))).toBeNull();
    expect(floorplan.wallAt(vec(500, 3), 10)?.id).toBe("r-bottom");
    expect(floorplan.wallAt(vec(500, 500), 10)).toBeNull();
  });
});

describe("Floorplan.setWallProps", () => {
  it("updates thickness and height", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    expect(floorplan.setWallProps("r-bottom", { thickness: 300, height: 2600 })).toBe(true);
    expect(floorplan.getWall("r-bottom")?.thickness).toBe(300);
    expect(floorplan.getWall("r-bottom")?.height).toBe(2600);
    expect(floorplan.setWallProps("unknown", { thickness: 1 })).toBe(false);
  });
});

describe("Floorplan serialization", () => {
  it("round-trips walls, properties and room identities", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider", thickness: 80 });
    floorplan.setWallProps("r-top", { height: 2700 });

    const json = floorplan.toJSON();
    expect(json.version).toBe(1);
    const restored = Floorplan.fromJSON(json, { epsilon: 1e-6 });

    expect(restored.getWalls()).toEqual(floorplan.getWalls());
    const rooms = restored.getRooms();
    expect(rooms).toHaveLength(2);
    expect(rooms.map((r) => r.id).sort()).toEqual(
      floorplan
        .getRooms()
        .map((r) => r.id)
        .sort(),
    );
    expect(restored.getWall("divider")?.thickness).toBe(80);
    expect(restored.getWall("r-top")?.height).toBe(2700);
  });

  it("restores a snapshot after mutations (undo/redo support)", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const snapshot = floorplan.snapshot();
    const roomId = floorplan.getRooms()[0].id;

    floorplan.dragVertex(vec(1000, 1000), vec(2000, 2000));
    floorplan.deleteWall("r-left");
    expect(floorplan.getRooms()).toHaveLength(0);

    floorplan.restore(snapshot);
    expect(floorplan.getWalls()).toHaveLength(4);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
  });
});

describe("Floorplan wall payloads", () => {
  it("carries a data payload through creation, props updates and serialization", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(1000, 0), {
      id: "w1",
      data: { semantics: { type: "door" }, swingDeg: 90 },
    });
    expect(floorplan.getWall("w1")?.data).toEqual({ semantics: { type: "door" }, swingDeg: 90 });

    // setWallProps must not wipe the payload.
    floorplan.setWallProps("w1", { thickness: 200 });
    expect(floorplan.getWall("w1")?.thickness).toBe(200);
    expect(floorplan.getWall("w1")?.data).toEqual({ semantics: { type: "door" }, swingDeg: 90 });

    expect(floorplan.setWallData("w1", { semantics: { type: "window" } })).toBe(true);
    expect(floorplan.getWall("w1")?.data).toEqual({ semantics: { type: "window" } });
    expect(floorplan.setWallData("unknown", {})).toBe(false);

    const restored = Floorplan.fromJSON(floorplan.toJSON(), { epsilon: 1e-6 });
    expect(restored.getWall("w1")?.data).toEqual({ semantics: { type: "window" } });
  });

  it("keeps the payload on both halves of a split", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.setWallData("r-bottom", { semantics: { type: "door" } });
    const halves = floorplan.splitWall("r-bottom", vec(800, 0));
    expect(halves).not.toBeNull();
    for (const half of halves!) {
      expect(half.data).toEqual({ semantics: { type: "door" } });
    }
  });

  it("keeps the payload on fragments created by a crossing", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(1000, 0), {
      id: "h",
      data: { semantics: { type: "wall" } },
    });
    floorplan.addWall(vec(500, -500), vec(500, 500), { id: "v" });
    const fragments = floorplan.getWalls().filter((w) => w.a.y === 0 && w.b.y === 0);
    expect(fragments).toHaveLength(2);
    for (const fragment of fragments) {
      expect(fragment.data).toEqual({ semantics: { type: "wall" } });
    }
  });

  it("only merges collinear walls with equal payloads", () => {
    const { floorplan } = makeFloorplan();
    floorplan.addWall(vec(0, 0), vec(500, 0), { id: "w1", data: { semantics: { type: "door" } } });
    floorplan.addWall(vec(500, 0), vec(1000, 0), {
      id: "w2",
      data: { semantics: { type: "window" } },
    });
    expect(floorplan.getWalls()).toHaveLength(2);

    const { floorplan: equal } = makeFloorplan();
    equal.addWall(vec(0, 0), vec(500, 0), { id: "w1", data: { semantics: { type: "door" } } });
    equal.addWall(vec(500, 0), vec(1000, 0), { id: "w2", data: { semantics: { type: "door" } } });
    expect(equal.getWalls()).toHaveLength(1);
  });
});

describe("Floorplan room payloads", () => {
  it("carries a room payload across recomputes and serialization", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    expect(floorplan.setRoomData(roomId, { floorMaterial: "parquet", name: "Stage" })).toBe(true);
    expect(floorplan.setRoomData("unknown", {})).toBe(false);

    // A geometry mutation recomputes rooms: id and payload must survive.
    floorplan.dragVertex(vec(1000, 1000), vec(1200, 1000));
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    expect(rooms[0].data).toEqual({ floorMaterial: "parquet", name: "Stage" });

    const restored = Floorplan.fromJSON(floorplan.toJSON(), { epsilon: 1e-6 });
    expect(restored.getRooms()[0].id).toBe(roomId);
    expect(restored.getRooms()[0].data).toEqual({ floorMaterial: "parquet", name: "Stage" });
  });

  it("gives the payload to a single successor when a room is split in two", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    floorplan.setRoomData(roomId, { floorMaterial: "parquet" });
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider" });
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(2);
    const withPayload = rooms.filter((r) => r.data !== undefined);
    expect(withPayload).toHaveLength(1);
    expect(withPayload[0].id).toBe(roomId);
    expect(withPayload[0].data).toEqual({ floorMaterial: "parquet" });
  });
});

describe("Floorplan.addWalls", () => {
  it("stamps a rectangular room in one call", () => {
    const { floorplan } = makeFloorplan();
    const walls = floorplan.addWalls([
      { a: vec(0, 0), b: vec(1000, 0), id: "s-bottom" },
      { a: vec(1000, 0), b: vec(1000, 1000), id: "s-right" },
      { a: vec(1000, 1000), b: vec(0, 1000), id: "s-top" },
      { a: vec(0, 1000), b: vec(0, 0), id: "s-left" },
    ]);
    expect(walls.map((w) => w.id).sort()).toEqual(["s-bottom", "s-left", "s-right", "s-top"]);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
  });

  it("welds stamped walls into the existing topology", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    // Stamp a room to the right; its left side is the existing r-right wall.
    floorplan.addWalls([
      { a: vec(1000, 0), b: vec(2000, 0), id: "s-bottom" },
      { a: vec(2000, 0), b: vec(2000, 1000), id: "s-right" },
      { a: vec(2000, 1000), b: vec(1000, 1000), id: "s-top" },
    ]);
    // 4 original walls + 3 stamped; the shared side is not duplicated and
    // no collinear merge happens at the degree-3 junctions.
    expect(floorplan.getWalls()).toHaveLength(7);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(2);
    for (const room of rooms) {
      expect(room.area).toBeCloseTo(1_000_000);
      expect(room.wallIds).toContain("r-right");
    }
  });

  it("splits existing walls that the stamp crosses", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWalls([{ a: vec(500, -500), b: vec(500, 1500), id: "cross" }]);
    // r-bottom and r-top split in two, the stamp in three segments.
    expect(floorplan.getWalls()).toHaveLength(9);
    expect(floorplan.getRooms()).toHaveLength(2);
  });

  it("skips degenerate entries and keeps existing room payloads", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    floorplan.setRoomData(roomId, { floorMaterial: "parquet" });
    const walls = floorplan.addWalls([
      { a: vec(5000, 5000), b: vec(5000, 5000) },
      { a: vec(2000, 0), b: vec(3000, 0), id: "far" },
    ]);
    expect(walls.map((w) => w.id)).toEqual(["far"]);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    expect(rooms[0].data).toEqual({ floorMaterial: "parquet" });
  });
});

describe("Floorplan.translateRoom", () => {
  it("returns false for an unknown room id", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    expect(floorplan.translateRoom("unknown", vec(100, 0))).toBe(false);
  });

  it("translates an isolated room rigidly", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    const roomId = floorplan.getRooms()[0].id;
    expect(floorplan.translateRoom(roomId, vec(100, 50))).toBe(true);
    const rooms = floorplan.getRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0].id).toBe(roomId);
    expect(rooms[0].area).toBeCloseTo(1_000_000);
    expect(rooms[0].centroid.x).toBeCloseTo(600);
    expect(rooms[0].centroid.y).toBeCloseTo(550);
    // Every corner moved exactly once by delta (no double-move at welded
    // corners): all endpoints sit on the translated rectangle.
    for (const wall of floorplan.getWalls()) {
      for (const pt of [wall.a, wall.b]) {
        expect([100, 1100]).toContain(pt.x);
        expect([50, 1050]).toContain(pt.y);
      }
    }
  });

  it("stretches the neighbouring room when the dragged room shares a wall", () => {
    const { floorplan } = makeFloorplan();
    addRect(floorplan, 0, 0, 1000, 1000, "r");
    floorplan.addWall(vec(500, 0), vec(500, 1000), { id: "divider" });
    const rooms = floorplan.getRooms();
    const left = rooms.find((r) => r.centroid.x < 500)!;
    const right = rooms.find((r) => r.centroid.x > 500)!;

    // Drag the left room 200mm to the left: it moves rigidly, the shared
    // divider follows, and the right room stretches to keep its far wall.
    expect(floorplan.translateRoom(left.id, vec(-200, 0))).toBe(true);

    const after = floorplan.getRooms();
    expect(after).toHaveLength(2);
    const leftAfter = after.find((r) => r.id === left.id)!;
    const rightAfter = after.find((r) => r.id === right.id)!;
    // Dragged room: rigid translate, same area.
    expect(leftAfter.area).toBeCloseTo(500_000);
    expect(leftAfter.centroid.x).toBeCloseTo(50);
    // Neighbour: resized, its far wall did not move.
    expect(rightAfter.area).toBeCloseTo(700_000);
    expect(rightAfter.centroid.x).toBeCloseTo(650);
    // The divider moved with the dragged room (exactly once, not twice).
    const divider = floorplan.getWall("divider")!;
    expect(divider.a.x).toBeCloseTo(300);
    expect(divider.b.x).toBeCloseTo(300);
  });
});
