import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStageEditor from "./blocking-stage-editor.component";
import {
  addCharacter,
  createEmptyStagePlanState,
  createProp,
  moveElement,
  removeElement,
} from "./stage-state.lib";
import { STAGE_COLORS } from "./blocking.config";
import Konva from "konva";

// react-konva needs a real canvas; replace it with DOM stubs — the Konva
// interactions themselves are covered by the pure lib tests. Node props are
// recorded so tests can assert on them (positions, opacity, filters, ...).
const konvaNodes = vi.hoisted(() => [] as { name: string; props: Record<string, unknown> }[]);
vi.mock("react-konva", async () => {
  const React = await import("react");
  const mk = (name: string) => (props: Record<string, unknown>) => {
    konvaNodes.push({ name, props });
    return React.createElement("div", { "data-konva": name }, props.children as React.ReactNode);
  };
  return {
    Stage: mk("Stage"),
    Layer: mk("Layer"),
    Group: mk("Group"),
    Rect: mk("Rect"),
    Circle: mk("Circle"),
    Ellipse: mk("Ellipse"),
    Text: mk("Text"),
    Line: mk("Line"),
    Transformer: mk("Transformer"),
  };
});
// the real konva package is imported for Konva.Filters.Grayscale
vi.mock("konva", () => ({
  default: { Filters: { Grayscale: () => "grayscale" } },
  Filters: { Grayscale: () => "grayscale" },
}));

function baseState() {
  return createEmptyStagePlanState("Acte I");
}

function renderEditor(overrides: Partial<Parameters<typeof BlockingStageEditor>[0]> = {}) {
  const props = {
    state: baseState(),
    selectedId: null,
    onSelect: vi.fn(),
    onCommit: vi.fn(),
    snapEnabled: true,
    gridMm: 250,
    ...overrides,
  };
  render(<BlockingStageEditor {...props} />);
  return props;
}

describe("BlockingStageEditor (#210)", () => {
  afterEach(() => cleanup());

  it("renders the stage canvas with an accessible label and no toolbar buttons", () => {
    renderEditor();
    expect(screen.getByRole("application", { name: "Stage" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to stage" })).toBeNull();
  });

  it("keyboard: arrows nudge the selected element, Escape deselects, Delete removes", () => {
    const withChar = addCharacter(baseState(), { id: "c1", label: "DORANTE" });
    const props = renderEditor({ state: withChar, selectedId: "char-c1" });
    const canvas = screen.getByRole("application", { name: "Stage" });
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(props.onCommit).toHaveBeenCalledWith(
      moveElement(
        withChar,
        "char-c1",
        withChar.elements[0].xMm + 250,
        withChar.elements[0].yMm,
        250,
      ),
    );
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(props.onSelect).toHaveBeenCalledWith(null);
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(props.onCommit).toHaveBeenCalledWith(removeElement(withChar, "char-c1"));
  });

  it("visually-hidden element list is Tab-accessible and selects elements", () => {
    const withProp = createProp(baseState(), "Table", 250);
    const props = renderEditor({ state: withProp });
    const list = screen.getByRole("list", { name: "Stage elements" });
    const item = screen.getByRole("button", { name: "Table" });
    expect(list).toBeTruthy();
    fireEvent.click(item);
    expect(props.onSelect).toHaveBeenCalledWith(withProp.elements[0].id);
  });

  it("shows no saving/error text in the viewer — the status bar owns the save status (#296)", () => {
    renderEditor();
    expect(screen.queryByText(/Saving/)).toBeNull();
    expect(screen.queryByText(/Save failed/)).toBeNull();
    expect(document.querySelector('[class*="status"]')).toBeNull();
  });
});

describe("movement cue focus on the stage (#249)", () => {
  afterEach(() => {
    cleanup();
    konvaNodes.length = 0;
  });

  const twoChars = () => {
    let state = addCharacter(baseState(), { id: "c1", label: "DORANTE" });
    state = addCharacter(state, { id: "c2", label: "CLÉON" });
    return state;
  };
  const focus = {
    elementId: "char-c1",
    from: { xMm: 1000, yMm: 2000, rotationDeg: 0 },
    to: { xMm: 3000, yMm: 2000, rotationDeg: 90 },
  };

  it("ghosts + trajectory are drawn ONLY for the focused element; others are dimmed+greyscale", () => {
    renderEditor({ state: twoChars(), focusMovementCue: focus });
    const groups = konvaNodes.filter((n) => n.name === "Group" && typeof n.props.id === "string");
    const c1 = groups.find((g) => g.props.id === "char-c1")!;
    const c2 = groups.find((g) => g.props.id === "char-c2")!;
    // ghost groups carry a ghost- id and belong to char-c1 only
    const ghosts = groups.filter((g) => String(g.props.id).startsWith("ghost-"));
    expect(ghosts).toHaveLength(2);
    expect(ghosts.every((g) => String(g.props.id).endsWith("char-c1"))).toBe(true);
    // the focused element is NOT dimmed, the other one is (alpha + greyscale)
    expect(c1.props.opacity).toBe(1);
    expect(c1.props.filters).toBeUndefined();
    expect(c2.props.opacity).toBe(0.35);
    expect(Array.isArray(c2.props.filters)).toBe(true);
    expect(typeof (c2.props.filters as unknown[])[0]).toBe("function"); // Grayscale filter
    // trajectory: a dashed line + a closed arrowhead triangle
    const lines = konvaNodes.filter((n) => n.name === "Line");
    const trajLine = lines.find((l) => Array.isArray(l.props.dash));
    const arrow = lines.find(
      (l) =>
        l.props.closed === true &&
        l.props.fill === "#3b82f6" &&
        Array.isArray(l.props.points) &&
        (l.props.points as number[]).length === 6,
    );
    expect(trajLine).toBeTruthy();
    expect(arrow).toBeTruthy();
    // the model's xMm/yMm is the marker CENTER: the line runs from the from
    // center (1000, 2000) to the to center (3000, 2000), arrow tip at the end
    expect(trajLine!.props.points).toEqual([1000, 2000, 3000, 2000]);
    expect(arrow!.props.points).toEqual([3000, 2000, 2780, 2140, 2780, 1860]); // tip at end center
  });

  it("in edit mode ghosts are black and draggable, other elements are inert, ESC hint shows (#249)", () => {
    renderEditor({ state: twoChars(), focusMovementCue: focus });
    const groups = konvaNodes.filter((n) => n.name === "Group" && typeof n.props.id === "string");
    const ghosts = groups.filter((g) => String(g.props.id).startsWith("ghost-"));
    expect(ghosts).toHaveLength(2);
    // ghosts are the only draggable items
    expect(ghosts.every((g) => g.props.draggable === true)).toBe(true);
    expect(groups.find((g) => g.props.id === "char-c1")!.props.draggable).toBe(false);
    expect(groups.find((g) => g.props.id === "char-c2")!.props.draggable).toBe(false);
    // ghosts are all black
    const rects = konvaNodes.filter((n) => n.name === "Rect" && n.props.fill === "#000000");
    expect(rects.length).toBeGreaterThanOrEqual(2); // the two ghost bodies
    // the ESC hint is NOT in the viewer anymore — it lives in the status bar (#293)
    expect(screen.queryByText("Hit ESC to exit movement cue mode")).toBeNull();
  });

  it("in edit mode a ghost is rotatable: transform-end commits the endpoint pose incl. rotation, and ghost clicks don't select elements (#249)", () => {
    const props = renderEditor({
      state: twoChars(),
      focusMovementCue: focus,
      onGhostMove: vi.fn(),
    });
    const ghost = konvaNodes.find(
      (n) => n.name === "Group" && String(n.props.id ?? "").startsWith("ghost-to-"),
    )!;
    expect(ghost.props.draggable).toBe(true);
    // rotating the "to" ghost commits its full pose (x, y, rotation)
    act(() => {
      ghost.props.onTransformEnd({
        target: {
          x: () => 3000,
          y: () => 2500,
          rotation: () => 90,
          scaleX: () => 1,
          scaleY: () => 1,
        },
      });
    });
    expect(props.onGhostMove).toHaveBeenCalledWith("to", {
      xMm: 3000,
      yMm: 2500,
      rotationDeg: 90,
    });
    // clicking a ghost selects it for the transformer but never changes the
    // element selection
    act(() => {
      ghost.props.onClick({ cancelBubble: false });
    });
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("Escape in movement-cue edit mode bubbles to window listeners so the tab can exit the mode (#249)", () => {
    renderEditor({ state: twoChars(), focusMovementCue: focus });
    const canvas = screen.getByRole("application", { name: "Stage" });
    const received: string[] = [];
    const onWin = (e: KeyboardEvent) => received.push(e.key);
    window.addEventListener("keydown", onWin);
    try {
      fireEvent.keyDown(canvas, { key: "Escape" });
      // the editor must NOT stopPropagation: the tab's window listener is
      // what clears the selected cue and exits movement-cue edit mode
      expect(received).toContain("Escape");
    } finally {
      window.removeEventListener("keydown", onWin);
    }
  });

  it("the currently speaking character gets an accent border (same as Script .current); others don't (#249)", () => {
    renderEditor({ state: twoChars(), speakingElementIds: new Set(["char-c1"]) });
    // the stroke is passed to the marker's inner shapes (pill rect, head
    // circle), so slice the node list between the two character groups
    const idx = (id: string) =>
      konvaNodes.findIndex((n) => n.name === "Group" && n.props.id === id);
    const i1 = idx("char-c1");
    const i2 = idx("char-c2");
    const c1Nodes = konvaNodes.slice(i1, i2);
    const c2Nodes = konvaNodes.slice(i2);
    expect(
      c1Nodes.some((n) => n.props.stroke === STAGE_COLORS.current && n.props.strokeWidth === 60),
    ).toBe(true);
    expect(c2Nodes.some((n) => n.props.stroke === STAGE_COLORS.current)).toBe(false);
  });

  it("no ghosts/trajectory when no movement cue is focused", () => {
    renderEditor({ state: twoChars() });
    const ghosts = konvaNodes.filter(
      (n) => n.name === "Group" && String(n.props.id ?? "").startsWith("ghost-"),
    );
    expect(ghosts).toHaveLength(0);
    const traj = konvaNodes.filter((n) => n.name === "Line" && Array.isArray(n.props.dash));
    expect(traj).toHaveLength(0);
  });

  it("a rotated element keeps its glyph center at (xMm, yMm) — no offset (#249)", () => {
    const withChar = addCharacter(baseState(), { id: "c1", label: "DORANTE" });
    const rotated = {
      ...withChar,
      elements: withChar.elements.map((el) => ({ ...el, rotationDeg: 90 })),
    };
    renderEditor({ state: rotated });
    const c1 = konvaNodes.find((n) => n.name === "Group" && n.props.id === "char-c1")!;
    // node sits exactly at the model center, with no offset: rotation pivots
    // around the glyph center, so the marker never shifts when rotated
    expect(c1.props.x).toBe(rotated.elements[0].xMm);
    expect(c1.props.y).toBe(rotated.elements[0].yMm);
    expect(c1.props.offsetX).toBe(0);
    expect(c1.props.offsetY).toBe(0);
    expect(c1.props.rotation).toBe(90);
  });

  it("renders the element at the resolved pose passed for the playhead (interpolated OR kept end pose) (#249)", () => {
    renderEditor({
      state: twoChars(),
      poseByElement: new Map([["char-c1", { xMm: 2000, yMm: 2000, rotationDeg: 45 }]]),
    });
    const c1 = konvaNodes.find((n) => n.name === "Group" && n.props.id === "char-c1")!;
    // the node position IS the element center (model xMm)
    expect(c1.props.x).toBe(2000);
    expect(c1.props.y).toBe(2000);
    expect(c1.props.rotation).toBe(45);
  });
});

describe("BlockingStageEditor HiDPI pixel ratio (#211)", () => {
  afterEach(() => cleanup());

  it("applies the current devicePixelRatio to Konva.pixelRatio on mount", () => {
    const original = window.devicePixelRatio;
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    try {
      renderEditor();
      expect((Konva as unknown as { pixelRatio: number }).pixelRatio).toBe(2);
    } finally {
      Object.defineProperty(window, "devicePixelRatio", {
        value: original,
        configurable: true,
      });
    }
  });
});

describe("movement-covered elements are not movable (#293 option A)", () => {
  afterEach(() => {
    cleanup();
    konvaNodes.length = 0;
  });

  const oneChar = () => addCharacter(baseState(), { id: "c1", label: "DORANTE" });

  it("an element in blockedMoveIds is not draggable and arrow keys don't move it", () => {
    const state = oneChar();
    const props = renderEditor({
      state,
      selectedId: "char-c1",
      blockedMoveIds: new Set(["char-c1"]),
    });
    const el = konvaNodes.find((n) => n.name === "Group" && n.props.id === "char-c1")!;
    expect(el.props.draggable).toBe(false);
    const canvas = screen.getByRole("application", { name: "Stage" });
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(props.onCommit).not.toHaveBeenCalled();
    // Delete still works (removal is not a move)
    fireEvent.keyDown(canvas, { key: "Delete" });
    expect(props.onCommit).toHaveBeenCalledWith(removeElement(state, "char-c1"));
  });

  it("an element NOT in blockedMoveIds stays draggable", () => {
    renderEditor({ state: oneChar(), selectedId: "char-c1", blockedMoveIds: new Set(["other"]) });
    const el = konvaNodes.find((n) => n.name === "Group" && n.props.id === "char-c1")!;
    expect(el.props.draggable).toBe(true);
  });

  it("onPoseCommit intercepts pose commits (option C retarget hook)", () => {
    const state = oneChar();
    const onPoseCommit = vi.fn();
    const props = renderEditor({ state, selectedId: "char-c1", onPoseCommit });
    const canvas = screen.getByRole("application", { name: "Stage" });
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    expect(props.onCommit).not.toHaveBeenCalled();
    expect(onPoseCommit).toHaveBeenCalledWith(
      "char-c1",
      moveElement(state, "char-c1", state.elements[0].xMm + 250, state.elements[0].yMm, 250),
    );
  });
});

describe("stage view zoom controls (#360)", () => {
  afterEach(() => cleanup());

  /** scaleX of the world group from the latest render pass */
  function worldScale(): number {
    const worlds = konvaNodes.filter((n) => n.props.name === "world");
    expect(worlds.length).toBeGreaterThan(0);
    return worlds[worlds.length - 1].props.scaleX as number;
  }

  it("zoom in/out scale the world view around the fit, reframe restores it", () => {
    renderEditor();
    const fit = worldScale();
    expect(fit).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(worldScale()).toBeCloseTo(fit * 1.25);

    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(worldScale()).toBeCloseTo(fit / 1.25);

    fireEvent.click(screen.getByRole("button", { name: "Reframe (show all)" }));
    expect(worldScale()).toBeCloseTo(fit);
  });

  it("the world group stays centered on the viewport center while zooming", () => {
    renderEditor();
    const world = () => {
      const worlds = konvaNodes.filter((n) => n.props.name === "world");
      return worlds[worlds.length - 1].props as { x: number; y: number; scaleX: number };
    };
    const before = world();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const after = world();
    // zoom pivots around the viewport center (jsdom measures 50x50):
    // offset' = c + (offset - c) * zoom with c = 25
    expect(after.x).toBeCloseTo(25 + (before.x - 25) * 1.25);
    expect(after.y).toBeCloseTo(25 + (before.y - 25) * 1.25);
  });
});

describe("content-based fit (#360)", () => {
  afterEach(() => {
    cleanup();
    konvaNodes.length = 0;
  });

  it("the fit shows items outside the plan dimensions, and reframe keeps them visible", () => {
    const far = createProp(baseState(), "Far prop", 250, undefined, { xMm: 20000, yMm: 20000 });
    const farId = far.elements[0].id;
    renderEditor({ state: far });

    const world = () => {
      const worlds = konvaNodes.filter((n) => n.props.name === "world");
      return worlds[worlds.length - 1].props as { x: number; y: number; scaleX: number };
    };
    const w = world();
    const el = konvaNodes.filter((n) => n.props.id === farId).pop()!.props as {
      x: number;
      y: number;
    };
    // the far prop center maps inside the 50x50 jsdom viewport
    const sx = w.x + el.x * w.scaleX;
    const sy = w.y + el.y * w.scaleX;
    expect(sx).toBeGreaterThanOrEqual(0);
    expect(sx).toBeLessThanOrEqual(50);
    expect(sy).toBeGreaterThanOrEqual(0);
    expect(sy).toBeLessThanOrEqual(50);

    // the view zoomed out compared to the plan-only fit
    const fitWithFar = w.scaleX;
    cleanup();
    konvaNodes.length = 0;
    renderEditor();
    const planOnly = konvaNodes.filter((n) => n.props.name === "world").pop()!.props
      .scaleX as number;
    expect(planOnly).toBeGreaterThan(fitWithFar);

    // reframe keeps the far item visible (zoom reset on the content fit)
    cleanup();
    konvaNodes.length = 0;
    renderEditor({ state: far });
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Reframe (show all)" }));
    const w2 = world();
    const el2 = konvaNodes.filter((n) => n.props.id === farId).pop()!.props as {
      x: number;
      y: number;
    };
    const sx2 = w2.x + el2.x * w2.scaleX;
    expect(sx2).toBeGreaterThanOrEqual(0);
    expect(sx2).toBeLessThanOrEqual(50);
  });
});
