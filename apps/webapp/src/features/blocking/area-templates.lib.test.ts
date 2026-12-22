import { describe, expect, it } from "vitest";
import {
  AREA_TEMPLATES,
  findTemplate,
  templateCenter,
  templateWallsAt,
} from "./area-templates.lib";
import { DEFAULT_STAGE_GRID_MM, WALL_THICKNESS_MM } from "./stage-state.lib";

describe("area templates (#330 phase 2, renamed #356)", () => {
  it("library presets have grid-aligned vertices and closed wall loops (#356)", () => {
    expect(AREA_TEMPLATES.map((t) => t.id)).toEqual(["square", "circle", "hexagon", "lshape"]);
    for (const t of AREA_TEMPLATES) {
      // closed loop: each wall's b is the next wall's a (last wraps to first)
      for (let i = 0; i < t.walls.length; i++) {
        const next = t.walls[(i + 1) % t.walls.length];
        expect(t.walls[i].b).toEqual(next.a);
      }
      // every vertex on the 250mm grid
      for (const w of t.walls) {
        for (const p of [w.a, w.b]) {
          expect(p.x % 250).toBe(0);
          expect(p.y % 250).toBe(0);
        }
      }
    }
    // rectangle presets keep 500mm-multiple bounding boxes
    for (const id of ["square", "lshape"]) {
      const t = findTemplate(id)!;
      expect(t.widthMm % 500).toBe(0);
      expect(t.heightMm % 500).toBe(0);
    }
  });

  it("circle stamps 24 walls, hexagon 6 (#356)", () => {
    expect(findTemplate("circle")!.walls).toHaveLength(24);
    expect(findTemplate("hexagon")!.walls).toHaveLength(6);
  });

  it("templateWallsAt translates walls so the template center sits at the drop point", () => {
    const square = findTemplate("square")!;
    // square is 5000x5000 -> center (2500, 2500); drop at (5000, 5000) -> delta (2500, 2500)
    const walls = templateWallsAt(square, { x: 5000, y: 5000 });
    expect(walls).toHaveLength(4);
    expect(walls[0]).toMatchObject({
      a: { x: 2500, y: 2500 },
      b: { x: 7500, y: 2500 },
      thickness: WALL_THICKNESS_MM,
      data: { semantics: { type: "wall" } },
    });
    expect(walls[2]).toMatchObject({ a: { x: 7500, y: 7500 }, b: { x: 2500, y: 7500 } });
  });

  it("dropping on a grid point keeps every wall endpoint on the grid", () => {
    for (const t of AREA_TEMPLATES) {
      const center = templateCenter(t);
      // drop centered on a grid multiple
      const drop = {
        x: Math.round(center.x / DEFAULT_STAGE_GRID_MM) * DEFAULT_STAGE_GRID_MM,
        y: Math.round(center.y / DEFAULT_STAGE_GRID_MM) * DEFAULT_STAGE_GRID_MM,
      };
      for (const w of templateWallsAt(t, drop)) {
        for (const p of [w.a, w.b]) {
          expect(p.x % DEFAULT_STAGE_GRID_MM).toBe(0);
          expect(p.y % DEFAULT_STAGE_GRID_MM).toBe(0);
        }
      }
    }
  });

  it("the L-shaped template stamps 6 walls forming one closed loop", () => {
    const lshape = findTemplate("lshape")!;
    const walls = templateWallsAt(lshape, { x: 0, y: 0 });
    expect(walls).toHaveLength(6);
    // bounding box centered on (0,0): x in [-3000, 3000], y in [-2000, 2000]
    const xs = walls.flatMap((w) => [w.a.x, w.b.x]);
    const ys = walls.flatMap((w) => [w.a.y, w.b.y]);
    expect(Math.min(...xs)).toBe(-3000);
    expect(Math.max(...xs)).toBe(3000);
    expect(Math.min(...ys)).toBe(-2000);
    expect(Math.max(...ys)).toBe(2000);
  });
});
