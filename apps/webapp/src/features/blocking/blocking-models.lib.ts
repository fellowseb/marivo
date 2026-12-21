/**
 * Declarative 3D models for stage items (#330 phase 5, milestone 1).
 *
 * Each catalog visual (and the audience seat) can carry a `model3d`: a
 * composition of transformed primitives authored at the catalog item's
 * default footprint, origin at the item center on the floor, +y = front
 * (downstage, the facing direction at rotation 0), z up, all in mm.
 *
 * `emitModel` turns a model + an instance (center, footprint, rotation,
 * colors) into renderer-agnostic extrude output: faces with sub-ids
 * (`${instanceId}#${primitiveIndex}`), sphere billboards, per-sub-id colors
 * and the model's top height (for the cutaway occludees). The 2D top-down
 * projection of the same models lands in milestone 2.
 *
 * Transform pipeline per primitive: emit at the local origin, scale plan
 * dimensions by the footprint ratio (heights stay absolute), apply the
 * local pitch (rotX), yaw by the instance rotation (+ the primitive's own
 * rotY), then translate by the (yawed, scaled) offset and the instance
 * center. Non-uniform instance scaling slightly distorts pitched
 * primitives and their normals — acceptable for decorative parts, and
 * exact when the instance matches the authoring footprint (the common
 * case).
 */

import {
  boxPrism,
  conePrism,
  cylinderPrism,
  type ExtrudedFace,
  type Vec3,
} from "@marivo/floorplan";

/** a sphere billboard: orthographic projection of a sphere is a circle */
export interface Billboard {
  id: string;
  center: Vec3;
  radius: number;
}

/** surface finish for the renderer's shading model (#347) */
export interface SurfaceMaterial {
  /** Blinn-Phong specular strength 0..1; absent = matte */
  specular?: number;
  /** specular exponent (renderer default: 32) */
  shininess?: number;
}

interface PrimBase {
  /** offset from the item origin; z = base elevation (sphere: bottom) */
  x?: number;
  y?: number;
  z?: number;
  /** local pitch about the x-axis, degrees (e.g. -90 lays a cone along +y) */
  rotX?: number;
  /** extra yaw about the primitive's own center, degrees (boxes) */
  rotY?: number;
  /** configuration param key providing the color (default "color") */
  colorParam?: string;
  /** fixed RGB overriding colorParam (heads, flames…) */
  colorFixed?: [number, number, number];
  /** specular highlight strength 0..1 (metal, varnish…); default matte (#347) */
  specular?: number;
  /** specular exponent; the renderer defaults to 32 (#347) */
  shininess?: number;
}

export interface PrimBox extends PrimBase {
  type: "box";
  w: number;
  d: number;
  h: number;
}
export interface PrimCylinder extends PrimBase {
  type: "cylinder";
  r: number;
  h: number;
  sides?: number;
}
export interface PrimCone extends PrimBase {
  type: "cone";
  r: number;
  h: number;
  sides?: number;
  apex: "up" | "down";
}
export interface PrimSphere extends PrimBase {
  type: "sphere";
  r: number;
}
export type Primitive = PrimBox | PrimCylinder | PrimCone | PrimSphere;

export interface ItemModel {
  primitives: Primitive[];
}

export interface ModelInstance {
  id: string;
  cx: number;
  cy: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  /** authoring footprint (catalog item defaults) */
  refWidthMm: number;
  refHeightMm: number;
  resolveColor: (colorParam: string) => [number, number, number];
}

export interface ModelEmission {
  faces: ExtrudedFace[];
  billboards: Billboard[];
  /** base color per face sub-id */
  colors: Map<string, [number, number, number]>;
  /** base color per billboard sub-id */
  circleColors: Map<string, [number, number, number]>;
  /** surface material per face sub-id (specular…); absent = matte (#347) */
  materials: Map<string, SurfaceMaterial>;
  /** highest point of the model in mm (cutaway occludees) */
  topMm: number;
}

/** "#rrggbb" → RGB tuple, null when unparseable */
export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function emitModel(model: ItemModel, inst: ModelInstance): ModelEmission {
  const s = (inst.widthMm / inst.refWidthMm + inst.heightMm / inst.refHeightMm) / 2 || 1;
  const yaw = (inst.rotationDeg * Math.PI) / 180;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const faces: ExtrudedFace[] = [];
  const billboards: Billboard[] = [];
  const colors = new Map<string, [number, number, number]>();
  const circleColors = new Map<string, [number, number, number]>();
  const materials = new Map<string, SurfaceMaterial>();
  let topMm = 0;

  model.primitives.forEach((prim, i) => {
    const subId = `${inst.id}#${i}`;
    const color = prim.colorFixed ?? inst.resolveColor(prim.colorParam ?? "color");

    // local emission at the origin (base at z = 0, sphere center at z = r)
    let localFaces: ExtrudedFace[] = [];
    let localBillboard: Billboard | null = null;
    switch (prim.type) {
      case "box":
        localFaces = boxPrism({
          id: subId,
          cx: 0,
          cy: 0,
          width: prim.w,
          depth: prim.d,
          height: prim.h,
        });
        topMm = Math.max(topMm, (prim.z ?? 0) + prim.h);
        break;
      case "cylinder":
        localFaces = cylinderPrism({
          id: subId,
          cx: 0,
          cy: 0,
          radius: prim.r,
          height: prim.h,
          sides: prim.sides,
        });
        topMm = Math.max(topMm, (prim.z ?? 0) + prim.h);
        break;
      case "cone":
        localFaces = conePrism({
          id: subId,
          cx: 0,
          cy: 0,
          radius: prim.r,
          height: prim.h,
          sides: prim.sides,
          apex: prim.apex,
        });
        topMm = Math.max(topMm, (prim.z ?? 0) + prim.h);
        break;
      case "sphere":
        localBillboard = { id: subId, center: { x: 0, y: 0, z: prim.r }, radius: prim.r };
        topMm = Math.max(topMm, (prim.z ?? 0) + 2 * prim.r);
        break;
    }

    // local pitch, then yaw (instance rotation + primitive's own rotY)
    const pitch = ((prim.rotX ?? 0) * Math.PI) / 180;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const totalYaw = yaw + ((prim.rotY ?? 0) * Math.PI) / 180;
    const cosE = Math.cos(totalYaw);
    const sinE = Math.sin(totalYaw);
    // offset: plan-scaled, yawed by the instance rotation only
    const ox = (prim.x ?? 0) * s;
    const oy = (prim.y ?? 0) * s;
    const tx = inst.cx + ox * cosY - oy * sinY;
    const ty = inst.cy + ox * sinY + oy * cosY;
    const tz = prim.z ?? 0;

    const xform = (v: Vec3): Vec3 => {
      const x = v.x * s;
      const y = v.y * s;
      const z = v.z;
      // pitch about x
      const yp = y * cosP - z * sinP;
      const zp = y * sinP + z * cosP;
      // yaw about z
      return {
        x: x * cosE - yp * sinE + tx,
        y: x * sinE + yp * cosE + ty,
        z: zp + tz,
      };
    };
    const xformNormal = (n: Vec3): Vec3 => {
      const yp = n.y * cosP - n.z * sinP;
      const zp = n.y * sinP + n.z * cosP;
      return { x: n.x * cosE - yp * sinE, y: n.x * sinE + yp * cosE, z: zp };
    };

    for (const f of localFaces) {
      faces.push({
        kind: f.kind,
        id: f.id,
        vertices: f.vertices.map(xform),
        normal: xformNormal(f.normal),
      });
      colors.set(subId, color);
      if (prim.specular) {
        materials.set(subId, { specular: prim.specular, shininess: prim.shininess });
      }
    }
    if (localBillboard) {
      const c = xform(localBillboard.center);
      billboards.push({ id: subId, center: c, radius: localBillboard.radius * s });
      circleColors.set(subId, color);
    }
  });

  return { faces, billboards, colors, circleColors, materials, topMm };
}

/* ------------------------------------------------------------------------- */
/* Model catalog (#330 phase 5 milestone 1). Primitives are authored at the  */
/* catalog item's default footprint — see blocking-visuals.lib.ts.           */
/* ------------------------------------------------------------------------- */

const WHITE: [number, number, number] = [255, 255, 255];
const FLAME: [number, number, number] = [254, 243, 199];

/** shared character body: inverted cone + head + shoulders + nose (facing) */
const characterBody: Primitive[] = [
  // inverted cone body: apex at the floor, shoulder ring (r=280) at z=1400
  { type: "cone", r: 280, h: 1400, apex: "down", sides: 12, colorParam: "color" },
  // head sphere resting on the shoulders (center z = 1400 + 250)
  { type: "sphere", r: 250, z: 1400, colorFixed: WHITE },
  // shoulder slab, flush with the cone's top ring
  { type: "box", w: 560, d: 220, h: 110, z: 1290, colorParam: "color" },
  // nose cone laid along +y (rotX -90), base on the head's front surface
  {
    type: "cone",
    r: 55,
    h: 170,
    apex: "up",
    rotX: -90,
    sides: 8,
    y: 250,
    z: 1650,
    colorFixed: WHITE,
  },
];

/** audience armchair, authored at ARMCHAIR_SIZE_MM (600 x 450) */
export const SEAT_MODEL: ItemModel = {
  primitives: [
    { type: "box", w: 540, d: 400, h: 90, z: 360, colorParam: "color" },
    { type: "box", w: 540, d: 70, h: 480, z: 450, y: 165, colorParam: "color" },
    { type: "box", w: 60, d: 400, h: 140, z: 450, x: -240, colorParam: "color" },
    { type: "box", w: 60, d: 400, h: 140, z: 450, x: 240, colorParam: "color" },
  ],
};

/** 3D models per catalog visualId; unmodeled visuals keep the fallback shapes */
export const ITEM_MODELS: Record<string, ItemModel> = {
  "prop-rect": {
    primitives: [{ type: "box", w: 800, d: 600, h: 1000, colorParam: "color" }],
  },
  "prop-circle": {
    primitives: [{ type: "cylinder", r: 300, h: 1000, sides: 12, colorParam: "color" }],
  },
  "prop-table": {
    primitives: [
      {
        type: "box",
        w: 3000,
        d: 1000,
        h: 90,
        z: 810,
        colorParam: "color",
        specular: 0.15,
        shininess: 20,
      },
      { type: "box", w: 90, d: 90, h: 810, x: -1400, y: -430, colorParam: "color" },
      { type: "box", w: 90, d: 90, h: 810, x: 1400, y: -430, colorParam: "color" },
      { type: "box", w: 90, d: 90, h: 810, x: -1400, y: 430, colorParam: "color" },
      { type: "box", w: 90, d: 90, h: 810, x: 1400, y: 430, colorParam: "color" },
    ],
  },
  "prop-chair": {
    primitives: [
      { type: "box", w: 480, d: 480, h: 70, z: 430, colorParam: "fabric" },
      {
        type: "box",
        w: 480,
        d: 60,
        h: 520,
        z: 450,
        y: 210,
        colorParam: "color",
        specular: 0.12,
        shininess: 16,
      },
      {
        type: "box",
        w: 50,
        d: 50,
        h: 430,
        x: -215,
        y: -215,
        colorParam: "color",
        specular: 0.12,
        shininess: 16,
      },
      {
        type: "box",
        w: 50,
        d: 50,
        h: 430,
        x: 215,
        y: -215,
        colorParam: "color",
        specular: 0.12,
        shininess: 16,
      },
      {
        type: "box",
        w: 50,
        d: 50,
        h: 430,
        x: -215,
        y: 215,
        colorParam: "color",
        specular: 0.12,
        shininess: 16,
      },
      {
        type: "box",
        w: 50,
        d: 50,
        h: 430,
        x: 215,
        y: 215,
        colorParam: "color",
        specular: 0.12,
        shininess: 16,
      },
    ],
  },
  "prop-rug": {
    primitives: [{ type: "box", w: 2000, d: 1200, h: 12, colorParam: "color" }],
  },
  "prop-candelabra": {
    primitives: [
      {
        type: "cylinder",
        r: 130,
        h: 30,
        sides: 12,
        colorParam: "color",
        specular: 0.35,
        shininess: 48,
      },
      {
        type: "cylinder",
        r: 22,
        h: 780,
        z: 30,
        sides: 8,
        colorParam: "color",
        specular: 0.35,
        shininess: 48,
      },
      {
        type: "box",
        w: 300,
        d: 40,
        h: 30,
        z: 780,
        colorParam: "color",
        specular: 0.35,
        shininess: 48,
      },
      { type: "sphere", r: 35, z: 810, x: -130, colorFixed: FLAME },
      { type: "sphere", r: 35, z: 810, colorFixed: FLAME },
      { type: "sphere", r: 35, z: 810, x: 130, colorFixed: FLAME },
    ],
  },
  "prop-floor-lamp": {
    primitives: [
      {
        type: "cylinder",
        r: 140,
        h: 40,
        sides: 12,
        colorParam: "color",
        specular: 0.3,
        shininess: 40,
      },
      {
        type: "cylinder",
        r: 24,
        h: 1440,
        z: 40,
        sides: 8,
        colorParam: "color",
        specular: 0.3,
        shininess: 40,
      },
      { type: "sphere", r: 110, z: 1480, colorParam: "shade" },
    ],
  },
  "prop-plant": {
    primitives: [
      { type: "cylinder", r: 170, h: 280, sides: 12, colorParam: "pot" },
      { type: "sphere", r: 190, z: 280, colorParam: "color" },
      { type: "sphere", r: 150, z: 380, x: 110, y: 60, colorParam: "color" },
      { type: "sphere", r: 150, z: 380, x: -110, y: -60, colorParam: "color" },
    ],
  },
  "character-base": { primitives: characterBody },
  "character-wig": {
    primitives: [
      ...characterBody,
      { type: "sphere", r: 265, z: 1430, y: -30, colorParam: "color" },
    ],
  },
  "character-scarf": {
    primitives: [
      ...characterBody,
      { type: "cylinder", r: 170, h: 90, z: 1310, sides: 12, colorParam: "color" },
    ],
  },
  "character-hat": {
    primitives: [
      ...characterBody,
      { type: "cylinder", r: 270, h: 25, z: 1875, sides: 12, colorParam: "color" },
      { type: "cylinder", r: 170, h: 140, z: 1900, sides: 12, colorParam: "color" },
    ],
  },
  "character-dress": {
    primitives: [
      ...characterBody,
      // gown: a slightly wider cone around the body, same height
      { type: "cone", r: 340, h: 1400, apex: "up", sides: 12, colorParam: "color" },
    ],
  },
  "character-wedding-dress": {
    primitives: [
      ...characterBody,
      { type: "cone", r: 340, h: 1400, apex: "up", sides: 12, colorFixed: [250, 250, 250] },
    ],
  },
};
