import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  CANVAS_MARGIN_PX,
  EDITOR_CANVAS_H,
  EDITOR_CANVAS_W,
  FloorplanEditorDialog,
  editorFit,
} from "./blocking-floorplan-editor-dialog.component";
import { createEmptyStagePlanState } from "./stage-state.lib";
import { STAGE_COLORS } from "./blocking.config";
import type { StagePlanState, StageZone } from "./stage-plan.models";
import { detectStageFront, generateGridZones } from "./blocking-zones.lib";
import { contentBoundsMm } from "./stage-state.lib";
import i18n from "../../i18n/i18n";

// react-konva needs a real canvas; replace it with DOM stubs and capture the
// Stage props so tests can fire synthetic mouse events at mm coordinates.
// Package geometry itself is covered by packages/floorplan tests and
// floorplan-bridge.lib.test.ts.
const stageProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
const lineProps = vi.hoisted(() => ({ current: [] as Record<string, unknown>[] }));
const circleProps = vi.hoisted(() => ({ current: [] as Record<string, unknown>[] }));
const rectProps = vi.hoisted(() => ({ current: [] as Record<string, unknown>[] }));
const textProps = vi.hoisted(() => ({ current: [] as Record<string, unknown>[] }));
const groupProps = vi.hoisted(() => ({ current: [] as Record<string, unknown>[] }));
vi.mock("react-konva", async () => {
  const React = await import("react");
  const mk = (name: string) => (props: Record<string, unknown>) => {
    if (name === "Stage") stageProps.current = props;
    if (name === "Line") lineProps.current.push(props);
    if (name === "Circle") circleProps.current.push(props);
    if (name === "Rect") rectProps.current.push(props);
    if (name === "Text") textProps.current.push(props);
    if (name === "Group") groupProps.current.push(props);
    return React.createElement("div", { "data-konva": name }, props.children as React.ReactNode);
  };
  return {
    Stage: mk("Stage"),
    Layer: mk("Layer"),
    Group: mk("Group"),
    Rect: mk("Rect"),
    Circle: mk("Circle"),
    Line: mk("Line"),
    Text: mk("Text"),
  };
});

/** test plan: 4000x3000 mm, fit inside the 760x540 canvas with the standard margin */
const DIMS = { width: 4000, height: 3000 };
const { scale: SCALE, offsetX: OFFSET_X, offsetY: OFFSET_Y } = editorFit(DIMS);

function baseState(): StagePlanState {
  const s = createEmptyStagePlanState("Test");
  s.plan.dimensionsMm = { ...DIMS };
  s.plan.floorplan = { version: 1, walls: [], areas: [], objects: [] };
  return s;
}

function eventAtMm(xMm: number, yMm: number) {
  return {
    target: {
      getStage: () => ({
        getPointerPosition: () => ({ x: xMm * SCALE + OFFSET_X, y: yMm * SCALE + OFFSET_Y }),
      }),
    },
  };
}

function fireStage(handler: "onMouseDown" | "onMouseMove" | "onMouseUp", xMm: number, yMm: number) {
  const fn = stageProps.current?.[handler] as ((e: unknown) => void) | undefined;
  if (!fn) throw new Error("Stage mock not rendered");
  act(() => {
    fn(eventAtMm(xMm, yMm));
  });
}

const mouseDownAtMm = (x: number, y: number) => fireStage("onMouseDown", x, y);
const mouseMoveAtMm = (x: number, y: number) => fireStage("onMouseMove", x, y);
const mouseUp = () => {
  const fn = stageProps.current?.onMouseUp as (() => void) | undefined;
  if (!fn) throw new Error("Stage mock not rendered");
  act(() => fn());
};

/** CSS cursor of the canvas wrapper div (parent of the mocked Stage div). */
function canvasCursor(): string {
  const stage = document.querySelector('[data-konva="Stage"]');
  const box = stage?.parentElement as HTMLElement | null;
  return box?.style.cursor ?? "";
}

/** the canvasBox div wrapping the mocked Stage */
function canvasBoxElement(): HTMLElement {
  const box = document.querySelector('[data-konva="Stage"]')?.parentElement as HTMLElement | null;
  if (!box) throw new Error("canvas box not found");
  return box;
}

/** jsdom has no DragEvent: dispatch MouseEvents named like drag events
 *  (React dispatches by type name; MouseEvent carries clientX/clientY). */
function fireDomDrag(
  type: "dragstart" | "dragover" | "drop" | "dragend",
  target: HTMLElement,
  init: { clientX?: number; clientY?: number; dataTransfer?: Record<string, unknown> },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
  });
  if (init.dataTransfer) {
    Object.defineProperty(event, "dataTransfer", { value: init.dataTransfer });
  }
  act(() => {
    target.dispatchEvent(event);
  });
}

function renderDialog(state: StagePlanState = baseState()) {
  const props = { state, onClose: vi.fn(), onSave: vi.fn() };
  render(<FloorplanEditorDialog {...props} />);
  return props;
}

function savedFloorplan(props: { onSave: ReturnType<typeof vi.fn> }, call = 0) {
  const saved = props.onSave.mock.calls[call][0] as StagePlanState;
  return saved.plan.floorplan;
}

describe("FloorplanEditorDialog (#330)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
  });

  it("renders the tool sections with undo/redo disabled initially", () => {
    renderDialog();
    expect(screen.getByText("Edit floorplan")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Draw wall" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Draw separator" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Seat" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Redo" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("tool buttons are icon-only and keep their tooltips", () => {
    renderDialog();
    for (const name of ["Draw wall", "Draw separator", "Seat"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn.getAttribute("title")).toBe(name);
      expect(btn.textContent).toBe("");
    }
  });

  it("undo/redo sit above the canvas", () => {
    renderDialog();
    const stage = document.querySelector('[data-konva="Stage"]');
    expect(stage).toBeTruthy();
    for (const name of ["Undo", "Redo"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn.compareDocumentPosition(stage!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("keeps a margin around the plan drawing inside the canvas", () => {
    const fit = editorFit(DIMS);
    expect(fit.offsetX).toBeGreaterThanOrEqual(CANVAS_MARGIN_PX);
    expect(fit.offsetY).toBeGreaterThanOrEqual(CANVAS_MARGIN_PX);
    expect(fit.offsetX + DIMS.width * fit.scale).toBeLessThanOrEqual(
      EDITOR_CANVAS_W - CANVAS_MARGIN_PX + 1e-9,
    );
    expect(fit.offsetY + DIMS.height * fit.scale).toBeLessThanOrEqual(
      EDITOR_CANVAS_H - CANVAS_MARGIN_PX + 1e-9,
    );
  });

  it("renders an infinite beige plane filling the canvas, without borders", () => {
    renderDialog();
    const plane = rectProps.current.find(
      (p) => p.width === EDITOR_CANVAS_W && p.height === EDITOR_CANVAS_H,
    );
    expect(plane).toMatchObject({ x: 0, y: 0, fill: STAGE_COLORS.floorFill });
    expect(plane?.stroke).toBeUndefined();
  });

  it("shows the snap grid by default and toggles it off", () => {
    renderDialog();
    const gridLines = () => lineProps.current.filter((p) => p.strokeScaleEnabled === false);
    expect(gridLines().length).toBeGreaterThan(0);

    lineProps.current = [];
    fireEvent.click(screen.getByRole("button", { name: "Show grid" }));
    expect(gridLines()).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Show grid" }));
    expect(gridLines().length).toBeGreaterThan(0);
  });

  it("click-to-place stamps an area template with its floor material in one undo step", () => {
    const props = renderDialog(); // empty 4000x3000 plan
    fireEvent.click(screen.getByRole("button", { name: /Square/ }));

    // ghost preview follows the cursor while in place-template mode
    mouseMoveAtMm(2500, 2500);
    expect(lineProps.current.filter((p) => p.opacity === 0.6)).toHaveLength(4);

    mouseDownAtMm(2500, 2500);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const fp = savedFloorplan(props);
    expect(fp.walls).toHaveLength(4);
    expect(fp.walls[0]).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } });
    expect(fp.areas).toHaveLength(1);
    expect(fp.areas[0].data).toMatchObject({ floorMaterial: "parquet" });
    // the stamped area is selected
    expect(screen.getByText("Floor material")).toBeTruthy();

    // a single undo removes the whole stamp
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(savedFloorplan(props, 1).walls).toHaveLength(0);
  });

  it("drag & drop stamps a template at the drop point with a live ghost", () => {
    const props = renderDialog();
    const box = canvasBoxElement();
    // the Stage is centered in the box; stub the box rect to the Stage size
    box.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: EDITOR_CANVAS_W,
        height: EDITOR_CANVAS_H,
        right: EDITOR_CANVAS_W,
        bottom: EDITOR_CANVAS_H,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    const templateBtn = screen.getByRole("button", { name: /Square/ });
    fireDomDrag("dragstart", templateBtn, {
      dataTransfer: { setData: vi.fn(), effectAllowed: "" },
    });

    // drag over the canvas at mm (2500, 2500) -> ghost preview of 4 walls
    const px = 2500 * SCALE + OFFSET_X;
    const py = 2500 * SCALE + OFFSET_Y;
    lineProps.current = [];
    fireDomDrag("dragover", box, { clientX: px, clientY: py, dataTransfer: { dropEffect: "" } });
    expect(lineProps.current.filter((p) => p.opacity === 0.6)).toHaveLength(4);

    // drop -> stamped, ghost cleared
    lineProps.current = [];
    fireDomDrag("drop", box, { clientX: px, clientY: py, dataTransfer: { dropEffect: "copy" } });
    expect(lineProps.current.filter((p) => p.opacity === 0.6)).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const fp = savedFloorplan(props);
    expect(fp.walls).toHaveLength(4);
    expect(fp.walls[0]).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 5000, y: 0 } });
    expect(fp.areas[0].data).toMatchObject({ floorMaterial: "parquet" });
  });

  it("wall type selector switches a wall between wall, curtain and separator (#356)", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 1000 }, b: { x: 4000, y: 1000 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(2000, 1000); // select the wall
    mouseUp();

    fireEvent.click(screen.getByRole("button", { name: "Curtain" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    let saved = savedFloorplan(props);
    expect(saved.walls[0].data?.semantics).toEqual({ type: "curtain" });

    fireEvent.click(screen.getByRole("button", { name: "Separator" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    saved = savedFloorplan(props, 1);
    expect(saved.walls[0].data?.semantics).toEqual({ type: "generic" });
    expect(saved.walls[0].data?.style?.role).toBe("separator");

    fireEvent.click(screen.getByRole("button", { name: "Wall" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    saved = savedFloorplan(props, 2);
    expect(saved.walls[0].data?.semantics).toEqual({ type: "wall" });
    expect(saved.walls[0].data?.style?.role).toBeUndefined();
  });

  it("draw wall: two clicks create a wall, Enter ends the chain, Save commits it", () => {
    const state = baseState();
    const props = renderDialog(state);
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500);
    mouseDownAtMm(2500, 500);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    // untouched parts of the state are preserved
    expect(saved.plan.name).toBe(state.plan.name);
    expect(saved.elements).toEqual(state.elements);
    const walls = saved.plan.floorplan.walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]).toMatchObject({
      a: { x: 500, y: 500 },
      b: { x: 2500, y: 500 },
      thickness: 100,
      data: { semantics: { type: "wall" } },
    });
  });

  it("draw wall chains: the next wall starts where the previous one ended", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500);
    mouseDownAtMm(2500, 500);
    mouseDownAtMm(2500, 2500);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(2);
    expect(walls[1]).toMatchObject({ a: { x: 2500, y: 500 }, b: { x: 2500, y: 2500 } });
  });

  it("separator creates a generic dashed wall", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw separator" }));
    mouseDownAtMm(0, 0);
    mouseDownAtMm(0, 2000);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(1);
    expect(walls[0].data).toMatchObject({
      semantics: { type: "generic" },
      style: { role: "separator" },
    });
  });

  it("seat tool places an armchair object centered on the click", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Seat" }));
    mouseDownAtMm(1000, 1000);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const objects = savedFloorplan(props).objects;
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({
      kind: "seat",
      xMm: 700,
      yMm: 775,
      widthMm: 600,
      heightMm: 450,
    });
  });

  it("selecting a wall shows Split; splitting cuts it at the midpoint", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    expect(screen.queryByRole("button", { name: "Split" })).toBeNull();
    mouseDownAtMm(1500, 0); // on the wall -> select
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(2);
    const segments = walls.map((w) => `${w.a.x},${w.a.y}-${w.b.x},${w.b.y}`).sort();
    expect(segments).toEqual(["0,0-1500,0", "1500,0-3000,0"]);
  });

  it("Delete key removes the selected wall", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(1500, 0);
    fireEvent.keyDown(document, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(savedFloorplan(props).walls).toHaveLength(0);
  });

  it("dragging a wall body translates it", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(1500, 0); // select + grab
    mouseMoveAtMm(1500, 500);
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]).toMatchObject({ a: { x: 0, y: 500 }, b: { x: 3000, y: 500 } });
  });

  it("wall drags lock to the dominant axis and stay on the grid by default", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(1500, 0);
    mouseMoveAtMm(1800, 100); // mostly horizontal, off-grid
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(1);
    // delta (300, 100) -> horizontal lock + grid rounding -> (250, 0)
    expect(walls[0]).toMatchObject({ a: { x: 250, y: 0 }, b: { x: 3250, y: 0 } });
  });

  it("draw snaps to an existing vertex within tolerance", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500);
    mouseDownAtMm(2990, 40); // ~41mm from w1's (3000,0) endpoint -> snaps to it
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(2);
    const drawn = walls.find((w) => w.id !== "w1");
    expect(drawn).toMatchObject({ a: { x: 500, y: 500 }, b: { x: 3000, y: 0 } });
  });

  it("holding Alt bypasses snapping when drawing", () => {
    const props = renderDialog();
    fireEvent.keyDown(document, { key: "Alt" });
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(503, 497);
    mouseDownAtMm(2503, 497);
    fireEvent.keyDown(document, { key: "Enter" });
    fireEvent.keyUp(document, { key: "Alt" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]).toMatchObject({ a: { x: 503, y: 497 }, b: { x: 2503, y: 497 } });
  });

  it("holding Alt bypasses the orthogonal/grid constraint when dragging a wall", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    fireEvent.keyDown(document, { key: "Alt" });
    mouseDownAtMm(1500, 0);
    mouseMoveAtMm(1600, 300);
    mouseUp();
    fireEvent.keyUp(document, { key: "Alt" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const walls = savedFloorplan(props).walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]).toMatchObject({ a: { x: 100, y: 300 }, b: { x: 3100, y: 300 } });
  });

  it("draw preview rubber-bands to the snapped point, not the raw cursor", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500); // chain start (on-grid)
    mouseMoveAtMm(640, 480); // raw cursor off-grid
    // the dashed preview line is the only Line with dash [200, 100]
    const preview = [...lineProps.current]
      .reverse()
      .find((p) => JSON.stringify(p.dash) === "[200,100]");
    // raw (640, 480) snaps to grid (750, 500)
    expect(preview?.points).toEqual([500, 500, 750, 500]);
  });

  it("highlights an existing vertex within snap tolerance when hovering in select mode", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    renderDialog(state);
    mouseMoveAtMm(2990, 40); // ~41mm from w1's (3000,0) endpoint
    const highlight = [...circleProps.current].reverse().find((p) => p.radius === 180);
    expect(highlight).toMatchObject({ x: 3000, y: 0 });
  });

  it("shows a live snapping indicator that flips while Alt is held", () => {
    renderDialog();
    expect(screen.getByText(/Snapping: on/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Alt" });
    expect(screen.getByText(/Snapping: off/)).toBeTruthy();
    fireEvent.keyUp(document, { key: "Alt" });
    expect(screen.getByText(/Snapping: on/)).toBeTruthy();
  });

  it("hovering a wall shows a halo and a grab cursor; moving away clears them", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    renderDialog(state);
    expect(canvasCursor()).toBe("default");
    mouseMoveAtMm(1500, 50); // 50mm from the wall -> within hit tolerance
    expect(canvasCursor()).toBe("grab");
    const halo = [...lineProps.current].reverse().find((p) => p.opacity === 0.3);
    expect(halo?.points).toEqual([0, 0, 3000, 0]);

    lineProps.current = [];
    mouseMoveAtMm(1500, 2000); // far from the wall
    expect(canvasCursor()).toBe("default");
    expect(lineProps.current.some((p) => p.opacity === 0.3)).toBe(false);
  });

  it("shows a grabbing cursor while dragging a wall, grab again on release", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thickness: 100 },
    ];
    renderDialog(state);
    mouseDownAtMm(1500, 0);
    expect(canvasCursor()).toBe("grabbing");
    mouseMoveAtMm(1500, 300);
    mouseUp();
    // the wall moved to y=250 (orthogonal + grid snap); the cursor is still over it
    expect(canvasCursor()).toBe("grab");
  });

  it("shows a crosshair cursor in the draw and seat-placement modes", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    expect(canvasCursor()).toBe("crosshair");
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" })); // toggle back
    expect(canvasCursor()).toBe("default");
    fireEvent.click(screen.getByRole("button", { name: "Seat" }));
    expect(canvasCursor()).toBe("crosshair");
  });

  it("undo/redo cover wall edits", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500);
    mouseDownAtMm(2500, 500);
    fireEvent.keyDown(document, { key: "Enter" });

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(savedFloorplan(props, 0).walls).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(savedFloorplan(props, 1).walls).toHaveLength(1);
  });

  it("selecting an area lets the user rename it and set its floor material", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 },
      { id: "w2", a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thickness: 100 },
      { id: "w3", a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 }, thickness: 100 },
      { id: "w4", a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, thickness: 100 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(2000, 1500); // inside the derived area
    const nameInput = screen.getByLabelText("Name") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Main stage" } });
    fireEvent.blur(nameInput);
    fireEvent.change(screen.getByLabelText("Floor material"), { target: { value: "parquet" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const areas = savedFloorplan(props).areas;
    expect(areas).toHaveLength(1);
    expect(areas[0].data).toMatchObject({ name: "Main stage", floorMaterial: "parquet" });
  });

  it("ESC cancels the pending draw chain first, then closes the dialog", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Draw wall" }));
    mouseDownAtMm(500, 500);
    fireEvent.keyDown(document, { key: "Escape" }); // ends the chain, not the dialog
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

describe("opening placement ghost (#330)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
  });

  const wallState = (): StagePlanState => {
    const s = baseState();
    s.plan.floorplan.walls = [
      {
        id: "w1",
        a: { x: 0, y: 0 },
        b: { x: 4000, y: 0 },
        thickness: 100,
        data: { semantics: { type: "wall" } },
      },
    ];
    return s;
  };

  const ghostLines = () =>
    lineProps.current.filter((p) => p.stroke === STAGE_COLORS.placementGhost);

  it("shows a colinear ghost only while the cursor is snapped on a wall", () => {
    renderDialog(wallState());
    fireEvent.click(screen.getByRole("button", { name: "Door" }));

    // far from any wall: no ghost at all (walls only)
    lineProps.current = [];
    mouseMoveAtMm(2000, 1500);
    expect(ghostLines()).toHaveLength(0);

    // near the wall: the ghost appears, colinear with the wall center-line
    lineProps.current = [];
    mouseMoveAtMm(2000, 200);
    const ghosts = ghostLines();
    expect(ghosts.length).toBeGreaterThan(0);
    const span = ghosts.find((p) => Array.isArray(p.dash));
    expect(span).toBeTruthy();
    const pts = span!.points as number[];
    // both endpoints on the wall center-line (y = 0): colinear
    expect(pts[1]).toBeCloseTo(0, 6);
    expect(pts[3]).toBeCloseTo(0, 6);
    // centered on the cursor projection (door default width 900mm)
    expect((pts[0] + pts[2]) / 2).toBeCloseTo(2000, 0);
    expect(Math.abs(pts[2] - pts[0])).toBeCloseTo(900, 6);
  });

  it("places the opening where the ghost was shown", () => {
    const props = renderDialog(wallState());
    fireEvent.click(screen.getByRole("button", { name: "Door" }));
    mouseMoveAtMm(2000, 200);
    mouseDownAtMm(2000, 200);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.openings).toHaveLength(1);
    expect(saved.openings![0]).toMatchObject({
      kind: "door",
      wallId: "w1",
      offsetMm: 2000,
      widthMm: 900,
    });
  });
});

describe("wall length (#339)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
    textProps.current = [];
  });

  const wallState = (): StagePlanState => {
    const s = baseState();
    s.plan.floorplan.walls = [
      {
        id: "w1",
        a: { x: 0, y: 0 },
        b: { x: 4000, y: 0 },
        thickness: 100,
        data: { semantics: { type: "wall" } },
      },
    ];
    return s;
  };

  it("shows the selected wall's length on the canvas and in the sidebar", () => {
    renderDialog(wallState());
    mouseDownAtMm(2000, 100);
    mouseUp();
    // sidebar input in meters
    expect((screen.getByLabelText("Length (m)") as HTMLInputElement).value).toBe("4.00");
    // on-canvas label
    expect(textProps.current.some((p) => p.text === "4.00 m")).toBe(true);
  });

  it("stretches the wall along its direction when a new length is entered", () => {
    const props = renderDialog(wallState());
    mouseDownAtMm(2000, 100);
    mouseUp();
    const input = screen.getByLabelText("Length (m)");
    fireEvent.change(input, { target: { value: "6" } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    // endpoint a fixed, b moved along the wall direction
    expect(saved.plan.floorplan.walls[0].a).toEqual({ x: 0, y: 0 });
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 6000, y: 0 });
    expect(saved.plan.floorplan.walls[0].thickness).toBe(100);
  });

  it("ignores an unchanged length and clamps out-of-range values", () => {
    const props = renderDialog(wallState());
    mouseDownAtMm(2000, 100);
    mouseUp();
    const input = screen.getByLabelText("Length (m)");
    // unchanged: no mutation recorded (undo stays disabled)
    fireEvent.change(input, { target: { value: "4" } });
    fireEvent.blur(input);
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
    // out of range: clamped to 0.1 m minimum
    fireEvent.change(input, { target: { value: "0.01" } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 100, y: 0 });
  });
});

describe("wall length label orientation (#339)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
    textProps.current = [];
  });

  const stateWithWall = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const st = baseState();
    st.plan.floorplan.walls = [
      { id: "w1", a, b, thickness: 100, data: { semantics: { type: "wall" } } },
    ];
    return st;
  };

  const labelRotation = () => {
    const label = textProps.current.find(
      (p) => typeof p.text === "string" && p.text.endsWith(" m"),
    );
    return label?.rotation as number | undefined;
  };

  it("keeps horizontal walls at 0°", () => {
    renderDialog(stateWithWall({ x: 0, y: 0 }, { x: 4000, y: 0 }));
    mouseDownAtMm(2000, 100);
    mouseUp();
    expect(labelRotation()).toBe(0);
  });

  it("rotates the label 90° for a vertical wall pointing down", () => {
    renderDialog(stateWithWall({ x: 0, y: 0 }, { x: 0, y: 4000 }));
    mouseDownAtMm(100, 2000);
    mouseUp();
    expect(labelRotation()).toBe(90);
  });

  it("also faces right (+90°) for a vertical wall pointing up", () => {
    renderDialog(stateWithWall({ x: 0, y: 4000 }, { x: 0, y: 0 }));
    mouseDownAtMm(100, 2000);
    mouseUp();
    expect(labelRotation()).toBe(90);
  });

  it("flips 180° so a leftward wall's label never reads upside down", () => {
    renderDialog(stateWithWall({ x: 4000, y: 0 }, { x: 0, y: 0 }));
    mouseDownAtMm(2000, 100);
    mouseUp();
    expect(labelRotation()).toBe(0);
  });

  it("follows diagonal walls (45°)", () => {
    renderDialog(stateWithWall({ x: 0, y: 0 }, { x: 3000, y: 3000 }));
    mouseDownAtMm(1500, 1600);
    mouseUp();
    expect(labelRotation()).toBeCloseTo(45, 6);
  });
});

describe("inline wall length editor (#339)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
    textProps.current = [];
  });

  const wallState = (a = { x: 0, y: 0 }, b = { x: 4000, y: 0 }): StagePlanState => {
    const st = baseState();
    st.plan.floorplan.walls = [
      { id: "w1", a, b, thickness: 100, data: { semantics: { type: "wall" } } },
    ];
    return st;
  };

  /** select the wall, then click its on-canvas length label */
  const openLabelEditor = (at: { x: number; y: number }) => {
    mouseDownAtMm(at.x, at.y);
    mouseUp();
    const label = textProps.current.find((p) => p.text === "4.00 m")!;
    act(() => (label.onClick as () => void)());
    return screen.getByTestId("wall-length-editor");
  };

  it("opens from the label click with the current length and side buttons", () => {
    renderDialog(wallState());
    const editor = openLabelEditor({ x: 2000, y: 100 });
    const input = within(editor).getByRole("spinbutton") as HTMLInputElement;
    expect(input.value).toBe("4.00");
    expect(within(editor).getByRole("button", { name: "Apply right" })).toBeTruthy();
    expect(within(editor).getByRole("button", { name: "Apply left" })).toBeTruthy();
  });

  it("Apply right moves the right end, keeping the left end fixed", () => {
    const props = renderDialog(wallState());
    const editor = openLabelEditor({ x: 2000, y: 100 });
    fireEvent.change(within(editor).getByRole("spinbutton"), { target: { value: "6" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Apply right" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.plan.floorplan.walls[0].a).toEqual({ x: 0, y: 0 });
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 6000, y: 0 });
  });

  it("Apply left moves the left end, keeping the right end fixed", () => {
    const props = renderDialog(wallState());
    const editor = openLabelEditor({ x: 2000, y: 100 });
    fireEvent.change(within(editor).getByRole("spinbutton"), { target: { value: "6" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Apply left" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.plan.floorplan.walls[0].a).toEqual({ x: -2000, y: 0 });
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 4000, y: 0 });
  });

  it("offers Apply top/bottom on vertical walls and moves the bottom end", () => {
    const props = renderDialog(wallState({ x: 0, y: 0 }, { x: 0, y: 4000 }));
    const editor = openLabelEditor({ x: 100, y: 2000 });
    expect(within(editor).queryByRole("button", { name: "Apply right" })).toBeNull();
    fireEvent.change(within(editor).getByRole("spinbutton"), { target: { value: "6" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Apply bottom" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.plan.floorplan.walls[0].a).toEqual({ x: 0, y: 0 });
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 0, y: 6000 });
  });

  it("Escape closes the editor without changing the wall", () => {
    const props = renderDialog(wallState());
    const editor = openLabelEditor({ x: 2000, y: 100 });
    fireEvent.change(within(editor).getByRole("spinbutton"), { target: { value: "6" } });
    fireEvent.keyDown(within(editor).getByRole("spinbutton"), { key: "Escape" });
    expect(screen.queryByTestId("wall-length-editor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.plan.floorplan.walls[0].b).toEqual({ x: 4000, y: 0 });
  });
});

describe("FloorplanEditorDialog zones (#352)", () => {
  afterEach(() => {
    cleanup();
    lineProps.current = [];
    circleProps.current = [];
    rectProps.current = [];
    textProps.current = [];
  });

  /** test plan with a stageFront line at y=2000 (audience at the bottom) */
  function stateWithStageFront(): StagePlanState {
    const s = baseState();
    s.plan.floorplan.walls = [
      {
        id: "stage-front",
        a: { x: 0, y: 2000 },
        b: { x: 4000, y: 2000 },
        thickness: 100,
        data: { semantics: { type: "generic" }, style: { role: "stageFront" } },
      },
    ];
    return s;
  }

  function stateWithZone(zone: StageZone): StagePlanState {
    const s = baseState();
    s.zones = [zone];
    return s;
  }

  const balcony: StageZone = {
    id: "zone-balcony",
    name: "Balcony",
    kind: "functional",
    rect: { xMm: 500, yMm: 500, widthMm: 1000, heightMm: 800 },
  };

  it("renders zones from the state with their labels centered in the zone", () => {
    renderDialog(stateWithZone(balcony));
    const label = textProps.current.find((p) => p.text === "Balcony")!;
    expect(label).toMatchObject({
      x: 500,
      y: 500,
      width: 1000,
      height: 800,
      align: "center",
      verticalAlign: "middle",
    });
    expect(
      rectProps.current.some(
        (p) => p.x === 500 && p.y === 500 && p.width === 1000 && p.height === 800,
      ),
    ).toBe(true);
  });

  it("generates the 9-grid template from the stageFront line and saves it", () => {
    const props = renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(9);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones).toHaveLength(9);
    const shorthands = saved.zones!.map((z) => z.shorthand).sort();
    expect(shorthands).toEqual(["C", "DSL", "DSC", "DSR", "SL", "SR", "USL", "USC", "USR"].sort());
    // stage rect = [0,4000]x[0,2000]; DSL = bottom-right cell
    const dsl = saved.zones!.find((z) => z.shorthand === "DSL")!;
    expect(dsl.rect).toEqual({ xMm: 2667, yMm: 1333, widthMm: 1333, heightMm: 667 });
    expect(dsl.frName).toBe("avant-scène cour");
    // default colors apply immediately: 9 distinct palette colors, no re-edit needed
    const colors = saved.zones!.map((z) => z.color);
    expect(colors.every((col) => typeof col === "string" && col.startsWith("#"))).toBe(true);
    expect(new Set(colors).size).toBe(9);
  });

  it("labels grid zones in English when the UI language is English", () => {
    renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    const texts = textProps.current.map((p) => p.text);
    expect(texts).toContain("DSL");
    expect(texts).not.toContain("DSL · avant-scène cour");
    expect(texts).not.toContain("avant-scène cour");
  });

  it("labels grid zones in French when the UI language is French", async () => {
    await i18n.changeLanguage("fr");
    try {
      renderDialog(stateWithStageFront());
      fireEvent.click(screen.getByRole("button", { name: "Générer la grille (9 zones)" }));
      const texts = textProps.current.map((p) => p.text);
      expect(texts).toContain("avant-scène cour");
      expect(texts).not.toContain("DSL");
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("clears all zones with the Clear zones button", () => {
    const props = renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(9);

    fireEvent.click(screen.getByRole("button", { name: "Clear zones" }));
    expect(screen.queryAllByPlaceholderText("Shorthand")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones).toBeUndefined();
  });

  it("disables Clear zones when there are no zones", () => {
    renderDialog(baseState());
    const button = screen.getByRole("button", { name: "Clear zones" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("repro: clear zones, move the stage front wall, generate 9-grid again", () => {
    const props = renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(9);

    fireEvent.click(screen.getByRole("button", { name: "Clear zones" }));
    expect(screen.queryAllByPlaceholderText("Shorthand")).toHaveLength(0);

    // drag the stageFront wall (y=2000) down to y=2600
    mouseDownAtMm(2000, 2000);
    mouseMoveAtMm(2000, 2600);
    mouseUp();

    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(9);

    // the grid must be anchored to the MOVED wall, not to a stale or
    // fallen-back front (default bottom edge = y=3000). Snapping rounds the
    // 600mm drag to 500mm, so the wall lands at y=2500.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const maxY = Math.max(...saved.zones!.map((z) => z.rect.yMm + z.rect.heightMm));
    expect(maxY).toBe(2500);
  });

  it("marking an area as stage auto-picks the front edge and anchors the grid (#356)", () => {
    const state = baseState();
    // rectangle room + audience seats below it
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 },
      { id: "w2", a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thickness: 100 },
      { id: "w3", a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 }, thickness: 100 },
      { id: "w4", a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, thickness: 100 },
    ];
    state.plan.floorplan.objects = [
      { id: "s1", kind: "seat", xMm: 1000, yMm: 3200, widthMm: 500, heightMm: 500 },
      { id: "s2", kind: "seat", xMm: 2000, yMm: 3200, widthMm: 500, heightMm: 500 },
    ];
    const props = renderDialog(state);
    // the no-stage warning shows before any area is flagged
    expect(screen.getByText(/No area is marked as stage/)).toBeTruthy();

    mouseDownAtMm(2000, 1500); // select the derived area
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Mark as stage" }));

    // warning cleared, front-edge hint shown, purple outline + triangle drawn
    expect(screen.queryByText(/No area is marked as stage/)).toBeNull();
    expect(screen.getByRole("button", { name: "Pick front edge" })).toBeTruthy();
    expect(
      lineProps.current.some(
        (p) => p.name === "stageAreaOutline" && p.stroke === STAGE_COLORS.stageArea,
      ),
    ).toBe(true);
    expect(
      lineProps.current.some(
        (p) => p.name === "stageAreaMarker" && p.fill === STAGE_COLORS.stageArea,
      ),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    // front edge auto-picked: the bottom wall, nearest the seats
    expect(saved.plan.floorplan.areas[0].data?.isStage).toBe(true);
    expect(saved.plan.floorplan.areas[0].data?.frontWallId).toBe("w3");

    // the grid anchors to the area front edge (bottom wall at y=3000)
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const gridded = props.onSave.mock.calls[1][0] as StagePlanState;
    const maxY = Math.max(...gridded.zones!.map((z) => z.rect.yMm + z.rect.heightMm));
    expect(maxY).toBe(3000);
  });

  it("clips the generated grid to the stage area outline (#356)", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 },
      { id: "w2", a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thickness: 100 },
      { id: "w3", a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 }, thickness: 100 },
      { id: "w4", a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, thickness: 100 },
    ];
    state.plan.floorplan.objects = [
      { id: "s1", kind: "seat", xMm: 1000, yMm: 3200, widthMm: 500, heightMm: 500 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(2000, 1500); // select the derived area
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Mark as stage" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones).toHaveLength(9);
    // every cell carries its clipped outline; for a rectangular area the
    // outline is the exact cell and stays inside the area
    for (const z of saved.zones!) {
      expect(z.points).toBeDefined();
      expect(z.points!.length).toBeGreaterThanOrEqual(4);
      const xs = z.points!.map((p) => p.xMm);
      const ys = z.points!.map((p) => p.yMm);
      // rect is the outline bbox
      expect(z.rect).toEqual({
        xMm: Math.min(...xs),
        yMm: Math.min(...ys),
        widthMm: Math.max(...xs) - Math.min(...xs),
        heightMm: Math.max(...ys) - Math.min(...ys),
      });
      for (const p of z.points!) {
        expect(p.xMm).toBeGreaterThanOrEqual(0);
        expect(p.xMm).toBeLessThanOrEqual(4000);
        expect(p.yMm).toBeGreaterThanOrEqual(0);
        expect(p.yMm).toBeLessThanOrEqual(3000);
      }
    }
    // rendered as closed filled outlines (Konva Lines), not plain Rects
    const zoneOutlines = lineProps.current.filter(
      (p) => p.closed === true && Array.isArray(p.dash) && p.fill && !p.name,
    );
    expect(zoneOutlines.length).toBe(9);
    // one label per zone, anchored on the outline centroid (rect area:
    // centroid = cell center, so the label box matches the cell rect)
    const dsl = saved.zones!.find((z) => z.shorthand === "DSL")!;
    const label = textProps.current.find((p) => p.text === "DSL");
    expect(label).toBeTruthy();
    expect(label!.x).toBe(dsl.rect.xMm);
    expect(label!.y).toBe(dsl.rect.yMm);
  });

  it("front edge moves only via the armed pick button, wall clicks select the wall (#356)", () => {
    const state = baseState();
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 },
      { id: "w2", a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thickness: 100 },
      { id: "w3", a: { x: 4000, y: 3000 }, b: { x: 0, y: 3000 }, thickness: 100 },
      { id: "w4", a: { x: 0, y: 3000 }, b: { x: 0, y: 0 }, thickness: 100 },
    ];
    state.plan.floorplan.objects = [
      { id: "s1", kind: "seat", xMm: 1000, yMm: 3200, widthMm: 500, heightMm: 500 },
    ];
    const props = renderDialog(state);
    mouseDownAtMm(2000, 1500); // select the area
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Mark as stage" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      (props.onSave.mock.calls[0][0] as StagePlanState).plan.floorplan.areas[0].data?.frontWallId,
    ).toBe("w3");

    // a plain click on a boundary wall selects the wall (type editable) and
    // does NOT move the front edge
    mouseDownAtMm(2000, 0);
    mouseUp();
    expect(screen.getByRole("button", { name: "Split" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(
      (props.onSave.mock.calls[1][0] as StagePlanState).plan.floorplan.areas[0].data?.frontWallId,
    ).toBe("w3");

    // re-select the area, arm the pick button, then click the top wall
    mouseDownAtMm(2000, 1500);
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Pick front edge" }));
    expect(screen.getByText(/Click one of the area's edges/)).toBeTruthy();
    mouseDownAtMm(2000, 0);
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[2][0] as StagePlanState;
    expect(saved.plan.floorplan.areas[0].data?.frontWallId).toBe("w1");
    // the area stays selected and the picking disarms
    expect(screen.getByRole("button", { name: "Unmark as stage" })).toBeTruthy();
    expect(screen.queryByText(/Click one of the area's edges/)).toBeNull();
  });

  it("follows the designated line when it is dragged sideways", () => {
    const props = renderDialog(stateWithStageFront());
    // drag the stageFront wall (y=2000, x 0..4000) left by 1000mm
    mouseDownAtMm(2000, 2000);
    mouseMoveAtMm(1000, 2000);
    mouseUp();

    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    // the wall now spans x -1000..3000: the grid follows it instead of
    // spanning the whole plan width
    expect(Math.min(...saved.zones!.map((z) => z.rect.xMm))).toBe(-1000);
    expect(Math.max(...saved.zones!.map((z) => z.rect.xMm + z.rect.widthMm))).toBe(3000);
  });

  it("adds a custom zone centered on the stage", () => {
    const props = renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Add zone" }));
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones).toHaveLength(1);
    expect(saved.zones![0]).toMatchObject({
      name: "New zone",
      kind: "custom",
      rect: { xMm: 1500, yMm: 750, widthMm: 1000, heightMm: 500 },
    });
    expect(saved.zones![0].color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("drags a named zone body to move it (snapped to the 250mm grid)", () => {
    const props = renderDialog(stateWithZone(balcony));
    mouseDownAtMm(1000, 900); // inside the zone body
    mouseMoveAtMm(1500, 1150); // delta (500, 250)
    mouseUp();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones![0].rect).toEqual({ xMm: 1000, yMm: 750, widthMm: 1000, heightMm: 800 });
  });

  it("drags a grid cell edge and moves the whole connected boundary line", () => {
    const s = stateWithStageFront();
    const front = detectStageFront(s.plan.floorplan, DIMS)!;
    s.zones = generateGridZones(DIMS, front);
    const props = renderDialog(s);

    // select the DSL cell by clicking its body (grid cells don't body-drag)
    mouseDownAtMm(3500, 1700);
    mouseUp();
    // grab its left edge (x=2667) and drag the boundary line to x=3000
    mouseDownAtMm(2667, 1667);
    mouseMoveAtMm(3000, 1667);
    mouseUp();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    const byShorthand = (sh: string) => saved.zones!.find((z) => z.shorthand === sh)!;
    // the 6 cells on the line moved; the cour column's left edges and the
    // centre column's right edges are all at x=3000 now
    expect(byShorthand("DSL").rect.xMm).toBe(3000);
    expect(byShorthand("SL").rect.xMm).toBe(3000);
    expect(byShorthand("USL").rect.xMm).toBe(3000);
    expect(byShorthand("DSC").rect.xMm + byShorthand("DSC").rect.widthMm).toBe(3000);
    expect(byShorthand("C").rect.xMm + byShorthand("C").rect.widthMm).toBe(3000);
    // off-line cells untouched
    expect(byShorthand("USR").rect.xMm).toBe(0);
    expect(byShorthand("DSR").rect.xMm).toBe(0);
  });

  it("deletes the selected zone with the Delete key", () => {
    const props = renderDialog(stateWithZone(balcony));
    mouseDownAtMm(1000, 900); // select the zone on the canvas
    mouseUp();
    fireEvent.keyDown(document, { key: "Delete" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones).toBeUndefined();
  });

  it("generates the grid without a stageFront wall (fallback orientation + hint)", () => {
    // baseState: no walls, no seats -> default fallback (audience at the bottom)
    const props = renderDialog(baseState());
    const btn = screen.getByRole("button", { name: "Generate 9-grid" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(btn.title).toContain("bottom edge");
    expect(screen.getByText(/No stage-front line found/)).toBeTruthy();

    fireEvent.click(btn);
    expect(screen.getAllByPlaceholderText("Shorthand")).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    // full 4000x3000 plan gridded, audience at the bottom -> DSL bottom-right
    const dsl = saved.zones!.find((z) => z.shorthand === "DSL")!;
    expect(dsl.rect).toEqual({ xMm: 2667, yMm: 2000, widthMm: 1333, heightMm: 1000 });
  });

  it("shows and edits the French zone name in the panel (matches the canvas labels)", () => {
    const props = renderDialog(stateWithStageFront());
    fireEvent.click(screen.getByRole("button", { name: "Generate 9-grid" }));
    // the panel shows the same bilingual labels as the canvas
    expect(screen.getByDisplayValue("Downstage left")).toBeTruthy();
    const frInput = screen.getByDisplayValue("avant-scène cour") as HTMLInputElement;
    expect(frInput.title).toBe("Name (FR)");

    // editing the French name commits on blur and saves
    fireEvent.change(frInput, { target: { value: "avant cour" } });
    fireEvent.blur(frInput);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = props.onSave.mock.calls[0][0] as StagePlanState;
    expect(saved.zones!.find((z) => z.shorthand === "DSL")!.frName).toBe("avant cour");
    // the English name is untouched
    expect(saved.zones!.find((z) => z.shorthand === "DSL")!.name).toBe("Downstage left");
  });
});

describe("FloorplanEditorDialog zoom controls (#360)", () => {
  afterEach(() => {
    cleanup();
    groupProps.current = [];
  });

  /** props of the world group from the latest render pass */
  function world() {
    const worlds = groupProps.current.filter((p) => p.name === "world");
    expect(worlds.length).toBeGreaterThan(0);
    return worlds[worlds.length - 1] as { x: number; y: number; scaleX: number };
  }

  it("renders the three controls and zoom in/out scale the world group", () => {
    renderDialog();
    const planFit = editorFit(DIMS);
    expect(world().scaleX).toBeCloseTo(planFit.scale);
    expect(world().x).toBeCloseTo(planFit.offsetX);

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(world().scaleX).toBeCloseTo(planFit.scale * 1.25);

    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(world().scaleX).toBeCloseTo(planFit.scale);
  });

  it("reframe fits the content bounds so out-of-plan items stay visible", () => {
    const state = baseState();
    // a wall far outside the 4000x3000 plan dimensions
    state.plan.floorplan.walls = [
      { id: "w1", a: { x: -6000, y: 0 }, b: { x: -6000, y: 3000 }, thickness: 100 },
    ];
    renderDialog(state);
    const planFit = editorFit(DIMS);
    expect(world().scaleX).toBeCloseTo(planFit.scale);

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Reframe (show all)" }));

    const bounds = contentBoundsMm(DIMS, state.plan.floorplan.walls, [], []);
    expect(bounds.minX).toBe(-6050);
    const contentFit = editorFit(DIMS, bounds);
    expect(contentFit.scale).toBeLessThan(planFit.scale);
    expect(world().scaleX).toBeCloseTo(contentFit.scale);
    expect(world().x).toBeCloseTo(contentFit.offsetX);
    expect(world().y).toBeCloseTo(contentFit.offsetY);
  });
});
