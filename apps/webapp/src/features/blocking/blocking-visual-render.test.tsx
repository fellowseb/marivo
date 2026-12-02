import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, render } from "@testing-library/react";

// capture the props of every rendered Konva shape
const shapes: { type: string; props: Record<string, unknown> }[] = [];
vi.mock("react-konva", () => ({
  Rect: (props: Record<string, unknown>) => {
    shapes.push({ type: "Rect", props });
    return null;
  },
  Line: (props: Record<string, unknown>) => {
    shapes.push({ type: "Line", props });
    return null;
  },
  Circle: (props: Record<string, unknown>) => {
    shapes.push({ type: "Circle", props });
    return null;
  },
}));

import { PropShapeNodes, CharacterMarkerNodes } from "./blocking-visual-render";
import { VISUAL_LIBRARY, visualDefaultColor } from "./blocking-visuals.lib";

describe("blocking-visual-render hit areas", () => {
  beforeEach(() => {
    shapes.length = 0;
  });
  afterEach(() => cleanup());

  // invisible transparent helper rects are NOT hit areas; every visible
  // geometry shape must listen
  const visibleShapes = () => shapes.filter((s) => s.props.fill !== "transparent");

  it.each(VISUAL_LIBRARY.filter((v) => v.kind === "prop"))(
    "prop visual %s: ALL visible geometry shapes are hit areas (listening)",
    (visual) => {
      render(
        <PropShapeNodes
          w={visual.defaultWidthMm}
          h={visual.defaultHeightMm}
          color={visualDefaultColor(visual)}
          visualId={visual.id}
          stroke="transparent"
          strokeWidth={0}
        />,
      );
      expect(visibleShapes().length).toBeGreaterThan(0);
      expect(visibleShapes().filter((s) => s.props.listening === false)).toEqual([]);
    },
  );

  it.each(VISUAL_LIBRARY.filter((v) => v.kind === "character"))(
    "character visual %s: ALL visible geometry shapes are hit areas (listening)",
    (visual) => {
      render(
        <CharacterMarkerNodes
          r={300}
          color={visualDefaultColor(visual)}
          accessory={visual.accessory}
          stroke="transparent"
          strokeWidth={0}
        />,
      );
      expect(visibleShapes().length).toBeGreaterThan(0);
      expect(visibleShapes().filter((s) => s.props.listening === false)).toEqual([]);
    },
  );

  it("character marker: the invisible centering bbox is NOT a hit area", () => {
    render(<CharacterMarkerNodes r={300} color="#3b82f6" stroke="transparent" strokeWidth={0} />);
    const bbox = shapes.filter((s) => s.props.fill === "transparent");
    expect(bbox.length).toBeGreaterThan(0);
    expect(bbox.every((s) => s.props.listening === false)).toBe(true);
  });

  it("rug border uses the border param color (#247)", () => {
    render(
      <PropShapeNodes
        w={2000}
        h={1200}
        color="#7c2d12"
        visualId="prop-rug"
        stroke="transparent"
        strokeWidth={0}
        params={{ border: "#123456" }}
      />,
    );
    const borders = shapes.filter((s) => s.props.stroke === "#123456");
    expect(borders.length).toBeGreaterThanOrEqual(2);
  });

  it("floor lamp shade uses the shade param color (#247)", () => {
    render(
      <PropShapeNodes
        w={400}
        h={1600}
        color="#374151"
        visualId="prop-floor-lamp"
        stroke="transparent"
        strokeWidth={0}
        params={{ shade: "#654321" }}
      />,
    );
    const shades = shapes.filter((s) => s.props.fill === "#654321");
    expect(shades).toHaveLength(1);
  });

  it("chair backrest (above the seat) is hittable", () => {
    render(
      <PropShapeNodes
        w={600}
        h={600}
        color="#92400e"
        visualId="prop-chair"
        stroke="transparent"
        strokeWidth={0}
      />,
    );
    const backrest = shapes.find(
      (s) => s.type === "Rect" && typeof s.props.y === "number" && (s.props.y as number) < 0,
    );
    expect(backrest).toBeTruthy();
    expect(backrest!.props.listening).not.toBe(false);
  });
});
