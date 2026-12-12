import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import FloorplanEditorDialog from "./blocking-floorplan-editor-dialog.component";
import { createEmptyStagePlanState } from "./stage-state.lib";
import type { StagePlanState } from "./stage-plan.models";

// react-konva needs a real canvas; replace it with DOM stubs and capture the
// Stage props so tests can fire synthetic mouse events at mm coordinates.
// Canvas geometry itself is covered by blocking-floorplan-edit.lib.test.ts.
const stageProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock("react-konva", async () => {
  const React = await import("react");
  const mk = (name: string) => (props: Record<string, unknown>) => {
    if (name === "Stage") stageProps.current = props;
    return React.createElement("div", { "data-konva": name }, props.children as React.ReactNode);
  };
  return {
    Stage: mk("Stage"),
    Layer: mk("Layer"),
    Group: mk("Group"),
    Rect: mk("Rect"),
    Circle: mk("Circle"),
    Line: mk("Line"),
  };
});

/** test plan: 4000x3000 mm -> scale 0.18, offsetX 20, offsetY 0 */
function baseState(): StagePlanState {
  const s = createEmptyStagePlanState("Test");
  s.plan.dimensionsMm = { width: 4000, height: 3000 };
  s.plan.background.elements = []; // start from an empty floor
  return s;
}

function mouseDownAtMm(xMm: number, yMm: number) {
  const px = xMm * 0.18 + 20;
  const py = yMm * 0.18;
  const ev = {
    target: { getStage: () => ({ getPointerPosition: () => ({ x: px, y: py }) }) },
  };
  const onMouseDown = stageProps.current?.onMouseDown as ((e: unknown) => void) | undefined;
  if (!onMouseDown) throw new Error("Stage mock not rendered");
  act(() => {
    onMouseDown(ev);
  });
}

function renderDialog(state: StagePlanState = baseState()) {
  const props = { state, onClose: vi.fn(), onSave: vi.fn() };
  render(<FloorplanEditorDialog {...props} />);
  return props;
}

describe("FloorplanEditorDialog (#308)", () => {
  afterEach(() => cleanup());

  it("renders the tools sections and hides characters/props while editing", () => {
    const state = baseState();
    state.elements = [
      { id: "c1", kind: "character", label: "DORANTE", xMm: 1000, yMm: 1000, layer: "characters" },
    ];
    renderDialog(state);
    expect(screen.getByText("Edit floorplan")).toBeTruthy();
    expect(screen.getByText("Walls")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wall" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Room separator" })).toBeTruthy();
    expect(screen.getByText("Theatre furniture")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Seat" })).toBeTruthy();
    // characters/props are never rendered in the editor
    expect(screen.queryByText("DORANTE")).toBeNull();
  });

  it("edge creation mode: clicks add nodes, Enter finishes a wall, Save commits it", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Wall" }));
    expect(screen.getByText(/Click on the plan to add edge nodes/)).toBeTruthy();
    mouseDownAtMm(500, 500);
    mouseDownAtMm(2500, 500);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const edges = saved.plan.background.elements;
    expect(edges).toHaveLength(1);
    expect(edges[0].semantics).toEqual({ type: "wall" });
    expect(edges[0].geometry).toEqual({
      kind: "path",
      points: [
        { xMm: 500, yMm: 500 },
        { xMm: 2500, yMm: 500 },
      ],
    });
  });

  it("room separator creates a dashed generic edge", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Room separator" }));
    mouseDownAtMm(0, 0);
    mouseDownAtMm(0, 2000);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const el = saved.plan.background.elements.find((e) => e.id.startsWith("edge-"));
    expect(el?.semantics).toEqual({ type: "generic" });
    expect(el?.style).toEqual({ role: "roomSeparator" });
  });

  it("furniture catalog: Seat places an armchair seat on click", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Seat" }));
    mouseDownAtMm(1000, 1000);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const seat = saved.plan.background.elements.find((e) => e.semantics.type === "seat");
    expect(seat).toBeTruthy();
    expect(seat?.style).toEqual({ role: "armchair" });
    expect(seat?.geometry).toMatchObject({ kind: "rect", xMm: 700, yMm: 775 }); // centered on (1000,1000)
  });

  it("selecting a wall shows Split; splitting inserts a midpoint node, saved on Save", () => {
    const state = baseState();
    state.plan.background.elements = [
      {
        id: "w1",
        semantics: { type: "wall" },
        geometry: {
          kind: "path",
          points: [
            { xMm: 0, yMm: 0 },
            { xMm: 3000, yMm: 0 },
          ],
        },
      },
    ];
    const props = renderDialog(state);
    expect(screen.queryByRole("button", { name: "Split" })).toBeNull();
    mouseDownAtMm(1500, 0); // on the wall -> select
    const splitBtn = screen.getByRole("button", { name: "Split" });
    fireEvent.click(splitBtn);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const wall = saved.plan.background.elements[0];
    expect(wall.geometry).toEqual({
      kind: "path",
      points: [
        { xMm: 0, yMm: 0 },
        { xMm: 1500, yMm: 0 },
        { xMm: 3000, yMm: 0 },
      ],
    });
  });

  it("ESC closes the modal (and cancels a pending edge first)", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Wall" }));
    mouseDownAtMm(500, 500);
    fireEvent.keyDown(document, { key: "Escape" }); // cancels pending edge, not the modal
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" }); // now closes
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("Cancel closes without saving", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onClose).toHaveBeenCalled();
    expect(props.onSave).not.toHaveBeenCalled();
  });
});
