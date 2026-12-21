import { describe, expect, it } from "vitest";
import {
  emitModel,
  hexToRgb,
  ITEM_MODELS,
  SEAT_MODEL,
  type ItemModel,
  type ModelInstance,
} from "./blocking-models.lib";

const RED: [number, number, number] = [200, 30, 30];

function instance(overrides: Partial<ModelInstance> = {}): ModelInstance {
  return {
    id: "el-1",
    cx: 1000,
    cy: 2000,
    widthMm: 800,
    heightMm: 600,
    rotationDeg: 0,
    refWidthMm: 800,
    refHeightMm: 600,
    resolveColor: () => RED,
    ...overrides,
  };
}

describe("hexToRgb (#330 phase 5)", () => {
  it("parses hex colors with or without #", () => {
    expect(hexToRgb("#f97316")).toEqual([249, 115, 22]);
    expect(hexToRgb("3b82f6")).toEqual([59, 130, 246]);
    expect(hexToRgb("not-a-color")).toBeNull();
  });
});

describe("emitModel (#330 phase 5)", () => {
  const boxModel: ItemModel = {
    primitives: [{ type: "box", w: 800, d: 600, h: 1000 }],
  };

  const centroid = (vertices: { x: number; y: number; z: number }[]) => ({
    x: vertices.reduce((s, v) => s + v.x, 0) / vertices.length,
    y: vertices.reduce((s, v) => s + v.y, 0) / vertices.length,
    z: vertices.reduce((s, v) => s + v.z, 0) / vertices.length,
  });

  it("emits a box at the instance center with sub-ids and colors", () => {
    const emission = emitModel(boxModel, instance());
    expect(emission.faces).toHaveLength(6);
    expect(emission.faces.every((f) => f.id === "el-1#0")).toBe(true);
    expect(emission.colors.get("el-1#0")).toEqual(RED);
    const c = centroid(emission.faces.flatMap((f) => f.vertices));
    expect(c.x).toBeCloseTo(1000, 6);
    expect(c.y).toBeCloseTo(2000, 6);
    expect(c.z).toBeCloseTo(500, 6);
    expect(emission.topMm).toBe(1000);
    expect(emission.billboards).toHaveLength(0);
  });

  it("rotates the composition around the instance center", () => {
    const emission = emitModel(boxModel, instance({ rotationDeg: 90 }));
    const vertices = emission.faces.flatMap((f) => f.vertices);
    const xs = vertices.map((v) => v.x);
    const ys = vertices.map((v) => v.y);
    // 90°: the 800mm width now spans y, the 600mm depth spans x
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(600, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(800, 6);
    const c = centroid(vertices);
    expect(c.x).toBeCloseTo(1000, 6);
    expect(c.y).toBeCloseTo(2000, 6);
  });

  it("scales plan dimensions with the footprint ratio, heights stay absolute", () => {
    const emission = emitModel(boxModel, instance({ widthMm: 1600, heightMm: 1200 }));
    const vertices = emission.faces.flatMap((f) => f.vertices);
    const xs = vertices.map((v) => v.x);
    const zs = vertices.map((v) => v.z);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1600, 6);
    expect(Math.max(...zs)).toBeCloseTo(1000, 6); // height unscaled
  });

  it("yawing rotates primitive offsets around the instance center", () => {
    const model: ItemModel = {
      primitives: [
        { type: "box", w: 100, d: 100, h: 100 },
        { type: "box", w: 100, d: 100, h: 100, x: 500 }, // offset +x
      ],
    };
    const emission = emitModel(model, instance({ rotationDeg: 90 }));
    const offset = emission.faces.filter((f) => f.id === "el-1#1").flatMap((f) => f.vertices);
    const c = centroid(offset);
    // +x offset yawed 90° (plan convention) points +y
    expect(c.x).toBeCloseTo(1000, 6);
    expect(c.y).toBeCloseTo(2500, 6);
  });

  it("lays a pitched cone along +y (nose) with its base at the offset", () => {
    const model: ItemModel = {
      primitives: [
        { type: "cone", r: 55, h: 170, apex: "up", rotX: -90, sides: 8, y: 250, z: 1650 },
      ],
    };
    const emission = emitModel(model, instance());
    const vertices = emission.faces.flatMap((f) => f.vertices);
    const ys = vertices.map((v) => v.y);
    const zs = vertices.map((v) => v.z);
    // cone lies along +y from the offset (2000 + 250) to + h
    expect(Math.min(...ys)).toBeCloseTo(2250, 6);
    expect(Math.max(...ys)).toBeCloseTo(2250 + 170, 6);
    // cross-section centered on the primitive z
    expect((Math.min(...zs) + Math.max(...zs)) / 2).toBeCloseTo(1650, 6);
    expect(emission.topMm).toBe(1650 + 170);
  });

  it("emits spheres as billboards with transformed centers", () => {
    const model: ItemModel = {
      primitives: [{ type: "sphere", r: 250, z: 1400, x: 100 }],
    };
    const emission = emitModel(model, instance({ rotationDeg: 90 }));
    expect(emission.faces).toHaveLength(0);
    expect(emission.billboards).toHaveLength(1);
    const head = emission.billboards[0];
    expect(head.id).toBe("el-1#0");
    // offset (100, 0) yawed 90° -> (0, 100); center z = 1400 + 250
    expect(head.center.x).toBeCloseTo(1000, 6);
    expect(head.center.y).toBeCloseTo(2100, 6);
    expect(head.center.z).toBeCloseTo(1650, 6);
    expect(head.radius).toBe(250);
    expect(emission.circleColors.get("el-1#0")).toEqual(RED);
    expect(emission.topMm).toBe(1400 + 500);
  });

  it("prefers fixed colors over the resolver", () => {
    const model: ItemModel = {
      primitives: [{ type: "box", w: 100, d: 100, h: 100, colorFixed: [1, 2, 3] }],
    };
    const emission = emitModel(model, instance());
    expect(emission.colors.get("el-1#0")).toEqual([1, 2, 3]);
  });

  it("passes the primitive's colorParam to the resolver", () => {
    const seen: string[] = [];
    const model: ItemModel = {
      primitives: [{ type: "box", w: 100, d: 100, h: 100, colorParam: "fabric" }],
    };
    emitModel(model, {
      ...instance(),
      resolveColor: (param) => {
        seen.push(param);
        return RED;
      },
    });
    expect(seen).toEqual(["fabric"]);
  });
});

describe("model catalog (#330 phase 5)", () => {
  it("character-base: inverted cone body + head + shoulders + nose, top at 1900", () => {
    const model = ITEM_MODELS["character-base"];
    expect(model).toBeTruthy();
    const emission = emitModel(model, {
      ...instance({ widthMm: 600, heightMm: 600, refWidthMm: 600, refHeightMm: 600 }),
      id: "char-1",
    });
    // body cone (12 sides -> 13 faces) + shoulders box (6) + nose cone (8 -> 9)
    expect(emission.faces).toHaveLength(28);
    expect(emission.billboards).toHaveLength(1);
    expect(emission.billboards[0].id).toBe("char-1#1");
    expect(emission.topMm).toBe(1900);
    // inverted cone: base ring on top at z = 1400
    const body = emission.faces.filter((f) => f.id === "char-1#0");
    const base = body.find((f) => f.kind === "object-top")!;
    expect(base.vertices.every((v) => v.z === 1400)).toBe(true);
  });

  it("every catalog model emits without throwing and reports a positive top", () => {
    for (const [visualId, model] of Object.entries(ITEM_MODELS)) {
      const emission = emitModel(model, {
        ...instance({
          id: visualId,
          widthMm: 600,
          heightMm: 600,
          refWidthMm: 600,
          refHeightMm: 600,
        }),
      });
      expect(emission.faces.length + emission.billboards.length).toBeGreaterThan(0);
      expect(emission.topMm).toBeGreaterThan(0);
    }
  });

  it("seat model: cushion + backrest + two armrests", () => {
    const emission = emitModel(SEAT_MODEL, {
      ...instance({ id: "seat-1", widthMm: 600, heightMm: 450, refWidthMm: 600, refHeightMm: 450 }),
    });
    expect(emission.faces).toHaveLength(24); // 4 boxes x 6 faces
    expect(emission.topMm).toBe(930); // backrest 450 + 480
  });

  it("propagates per-primitive surface materials, matte when absent (#347)", () => {
    const model: ItemModel = {
      primitives: [
        { type: "box", w: 800, d: 600, h: 1000, specular: 0.35, shininess: 48 },
        { type: "box", w: 100, d: 100, h: 100 },
      ],
    };
    const emission = emitModel(model, instance());
    expect(emission.materials.get("el-1#0")).toEqual({ specular: 0.35, shininess: 48 });
    expect(emission.materials.has("el-1#1")).toBe(false);
  });

  it("catalog metals carry a specular finish, flames and fabric stay matte (#347)", () => {
    const candelabra = emitModel(ITEM_MODELS["prop-candelabra"], instance());
    expect(candelabra.materials.get("el-1#0")?.specular).toBe(0.35);
    expect(candelabra.materials.get("el-1#1")?.shininess).toBe(48);
    // flames are sphere billboards: no face material
    expect(candelabra.materials.has("el-1#3")).toBe(false);
    const chair = emitModel(ITEM_MODELS["prop-chair"], instance());
    // fabric seat matte, wood frame slightly glossy
    expect(chair.materials.has("el-1#0")).toBe(false);
    expect(chair.materials.get("el-1#1")?.specular).toBe(0.12);
  });
});
