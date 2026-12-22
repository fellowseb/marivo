import { describe, expect, it } from "vitest";
import {
  AREA_TEMPLATES,
  findTemplate,
  templateCenter,
  templateWallsAt,
} from "./area-templates.lib";
import { DEFAULT_STAGE_GRID_MM, WALL_THICKNESS_MM } from "./stage-state.lib";

describe("area templates (#330 phase 2, renamed #356)", () => {
  it("library presets have grid-aligned dimensions and closed wall loops", () => {
    expect(AREA_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    for (const t of AREA_TEMPLATES) {
      expect(t.widthMm % 500).toBe(0);
      expect(t.heightMm % 500).toBe(0);
      // closed loop: each wall's b is the next wall's a (last wraps to first)
      for (let i = 0; i < t.walls.length; i++) {
        const next = t.walls[(i + 1) % t.walls.length];
        expect(t.walls[i].b).toEqual(next.a);
      }
    }
  });

  it("templateWallsAt translates walls so the template center sits at the drop point", () => {
    const small = findTemplate("small")!;
    // small is 4000x3000 -> center (2000, 1500); drop at (5000, 5000) -> delta (3000, 3500)
    const walls = templateWallsAt(small, { x: 5000, y: 5000 });
    expect(walls).toHaveLength(4);
    expect(walls[0]).toMatchObject({
      a: { x: 3000, y: 3500 },
      b: { x: 7000, y: 3500 },
      thickness: WALL_THICKNESS_MM,
      data: { semantics: { type: "wall" } },
    });
    expect(walls[2]).toMatchObject({ a: { x: 7000, y: 6500 }, b: { x: 3000, y: 6500 } });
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
