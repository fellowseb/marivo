import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStageEditor from "./blocking-stage-editor.component";
import {
  addCharacter,
  createEmptyStagePlanState,
  createProp,
  moveElement,
  removeElement,
} from "./stage-state.lib";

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
    saving: false,
    saveError: null,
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

  it("shows saving / error status", () => {
    renderEditor({ saving: true });
    expect(screen.getByText("Saving…")).toBeTruthy();
    cleanup();
    renderEditor({ saveError: "boom" });
    expect(screen.getByText("Save failed: boom")).toBeTruthy();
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
    // aligned with the ghost centers (character marker width = 600mm => +300):
    // the line runs center-to-center and the arrow TIP is exactly at the end center
    expect(trajLine!.props.points).toEqual([1300, 2300, 3300, 2300]); // from/to centers
    expect(arrow!.props.points).toEqual([3300, 2300, 3080, 2440, 3080, 2160]); // tip at end center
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

  it("while the playhead is inside a movement cue, the element renders at the interpolated pose", () => {
    renderEditor({
      state: twoChars(),
      activeMovementByElement: new Map([
        ["char-c1", { from: focus.from, to: focus.to, progress: 0.5 }],
      ]),
    });
    const c1 = konvaNodes.find((n) => n.name === "Group" && n.props.id === "char-c1")!;
    // character marker width = 600mm: x = pose.xMm + w/2 = 2000 + 300
    expect(c1.props.x).toBe(2300);
    expect(c1.props.rotation).toBe(45); // 0 -> 90 at 50%
  });
});
