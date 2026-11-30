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
import { VISUAL_LIBRARY } from "./blocking-visuals.lib";

describe("blocking-visual-render hit areas", () => {
  beforeEach(() => {
    shapes.length = 0;
  });
  afterEach(() => cleanup());

  it.each(VISUAL_LIBRARY.filter((v) => v.category === "prop"))(
    "prop visual %s has at least one listening (hittable) shape",
    (visual) => {
      render(
        <PropShapeNodes
          w={visual.defaultWidthMm}
          h={visual.defaultHeightMm}
          color={visual.defaultColor}
          visualId={visual.id}
          stroke="transparent"
          strokeWidth={0}
        />,
      );
      const hittable = shapes.filter((s) => s.props.listening !== false);
      expect(hittable.length).toBeGreaterThan(0);
    },
  );

  it("character marker has a listening body shape", () => {
    render(<CharacterMarkerNodes r={300} color="#3b82f6" stroke="transparent" strokeWidth={0} />);
    const hittable = shapes.filter((s) => s.props.listening !== false);
    expect(hittable.length).toBeGreaterThan(0);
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
