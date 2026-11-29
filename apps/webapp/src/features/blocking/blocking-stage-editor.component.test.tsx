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
// interactions themselves are covered by the pure lib tests.
vi.mock("react-konva", async () => {
  const React = await import("react");
  const mk = (name: string) => (props: Record<string, unknown>) =>
    React.createElement("div", { "data-konva": name }, props.children as React.ReactNode);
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
