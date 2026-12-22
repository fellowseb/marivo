import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  REFRAME_VIEW,
  ZOOM_STEP,
  zoomBy,
  zoomedFit,
  type ViewFit,
} from "./stage-zoom.lib";

const FIT: ViewFit = { scale: 0.1, offsetX: 100, offsetY: 50 };

describe("zoomedFit (#360)", () => {
  it("is the identity on the reframe view", () => {
    expect(zoomedFit(FIT, 800, 600, REFRAME_VIEW)).toEqual(FIT);
  });

  it("scales around the viewport center", () => {
    const view = { zoom: 2, dx: 0, dy: 0 };
    const out = zoomedFit(FIT, 800, 600, view);
    expect(out.scale).toBeCloseTo(0.2);
    // the world point displayed at the viewport center stays at the center:
    // screen = offset + world * scale  =>  world at center is invariant
    const worldAtCenterX = (400 - FIT.offsetX) / FIT.scale;
    const worldAtCenterY = (300 - FIT.offsetY) / FIT.scale;
    expect(out.offsetX + worldAtCenterX * out.scale).toBeCloseTo(400);
    expect(out.offsetY + worldAtCenterY * out.scale).toBeCloseTo(300);
  });

  it("applies the pan offset on top", () => {
    const out = zoomedFit(FIT, 800, 600, { zoom: 1, dx: 30, dy: -20 });
    expect(out.offsetX).toBeCloseTo(FIT.offsetX + 30);
    expect(out.offsetY).toBeCloseTo(FIT.offsetY - 20);
  });
});

describe("zoomBy (#360)", () => {
  it("steps multiplicatively", () => {
    expect(zoomBy(REFRAME_VIEW, ZOOM_STEP).zoom).toBeCloseTo(1.25);
    expect(zoomBy(REFRAME_VIEW, 1 / ZOOM_STEP).zoom).toBeCloseTo(0.8);
  });

  it("clamps to the min/max zoom", () => {
    expect(zoomBy({ zoom: MAX_ZOOM, dx: 0, dy: 0 }, ZOOM_STEP).zoom).toBe(MAX_ZOOM);
    expect(zoomBy({ zoom: MIN_ZOOM, dx: 0, dy: 0 }, 1 / ZOOM_STEP).zoom).toBe(MIN_ZOOM);
  });

  it("preserves the pan offset", () => {
    expect(zoomBy({ zoom: 1, dx: 10, dy: 5 }, ZOOM_STEP)).toEqual({
      zoom: 1.25,
      dx: 10,
      dy: 5,
    });
  });
});
