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
  Group: (props: Record<string, unknown>) => {
    shapes.push({ type: "Group", props });
    return props.children;
  },
}));

import { PropShapeNodes, CharacterMarkerNodes, SeatShapeNodes } from "./blocking-visual-render";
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

describe("simplified B&W render mode (#330 phase 3)", () => {
  beforeEach(() => {
    shapes.length = 0;
  });
  afterEach(() => cleanup());

  it("character: a single white circle with a black outline (plus the invisible pivot rect)", () => {
    render(
      <CharacterMarkerNodes
        r={300}
        color="#3b82f6"
        stroke="transparent"
        strokeWidth={0}
        simplified
      />,
    );
    const circles = shapes.filter((s) => s.type === "Circle");
    expect(circles).toHaveLength(1);
    expect(circles[0].props).toMatchObject({ radius: 300, fill: "#ffffff", stroke: "#000000" });
    // no catalog pill/head/accessory shapes remain
    expect(shapes.filter((s) => s.type === "Rect" && s.props.fill !== "transparent")).toHaveLength(
      0,
    );
    expect(shapes.filter((s) => s.type === "Line")).toHaveLength(0);
  });

  it("character: a highlight stroke from the canvas wins over the default black", () => {
    render(
      <CharacterMarkerNodes r={300} color="#3b82f6" stroke="#1f313c" strokeWidth={60} simplified />,
    );
    const circle = shapes.find((s) => s.type === "Circle")!;
    expect(circle.props).toMatchObject({ stroke: "#1f313c", strokeWidth: 60 });
  });

  it("prop: a white box with a black outline and a two-diagonal cross", () => {
    render(
      <PropShapeNodes
        w={800}
        h={600}
        color="#f97316"
        visualId="prop-floor-lamp"
        stroke="transparent"
        strokeWidth={0}
        simplified
      />,
    );
    const rects = shapes.filter((s) => s.type === "Rect");
    expect(rects).toHaveLength(1);
    expect(rects[0].props).toMatchObject({
      x: -400,
      y: -300,
      width: 800,
      height: 600,
      fill: "#ffffff",
      stroke: "#000000",
    });
    const crosses = shapes.filter((s) => s.type === "Line");
    expect(crosses).toHaveLength(2);
    expect(crosses[0].props.points).toEqual([-400, -300, 400, 300]);
    expect(crosses[1].props.points).toEqual([-400, 300, 400, -300]);
    // the box is the hit area; the cross lines are not separate hit targets
    expect(crosses.every((c) => c.props.listening === false)).toBe(true);
    expect(rects[0].props.listening).not.toBe(false);
  });

  it("seat: a plain white box with a black outline, ignoring the armchair glyph", () => {
    render(
      <SeatShapeNodes
        obj={{ id: "s1", kind: "seat", xMm: 100, yMm: 200, widthMm: 600, heightMm: 450 }}
        simplified
      />,
    );
    const rects = shapes.filter((s) => s.type === "Rect");
    expect(rects).toHaveLength(1);
    expect(rects[0].props).toMatchObject({
      x: 0,
      y: 0,
      width: 600,
      height: 450,
      fill: "#ffffff",
      stroke: "#000000",
    });
  });
});
