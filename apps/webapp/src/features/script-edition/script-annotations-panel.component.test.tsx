import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ScriptAnnotationsPanel from "./script-annotations-panel.component";

function renderPanel(overrides: Partial<Parameters<typeof ScriptAnnotationsPanel>[0]> = {}) {
  const props = {
    count: 3,
    showAll: false,
    onToggleShowAll: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ScriptAnnotationsPanel {...props} />);
  return props;
}

describe("ScriptAnnotationsPanel (#310)", () => {
  afterEach(() => cleanup());

  it("renders the title, the Show annotations toggle and the Previous/Next navigation", () => {
    const props = renderPanel();
    expect(screen.getByText("Annotations")).toBeTruthy();
    expect(screen.getByText("Show annotations")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(props.onPrevious).toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalled();
  });

  it("the Show annotations toggle reports changes (persisted by the caller)", () => {
    const props = renderPanel({ showAll: false });
    fireEvent.click(screen.getByText("Show annotations"));
    expect(props.onToggleShowAll).toHaveBeenCalledWith(true);
  });

  it("disables navigation when there are no annotations", () => {
    renderPanel({ count: 0 });
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ScriptAnnotationsPanel items (issue 325, phones)", () => {
  afterEach(() => cleanup());

  it("lists the active annotations' text, line and author, and reports selection", () => {
    const onSelectItem = vi.fn();
    renderPanel({
      items: [
        { id: "a1", text: "Watch the trapdoor", authorName: "Alice", lineId: "l1", lineNumber: 12 },
        { id: "a2", text: "Slower here", authorName: "Bob", lineId: "l2", lineNumber: 15 },
      ],
      onSelectItem,
    });
    expect(screen.getByText("Watch the trapdoor")).toBeTruthy();
    expect(screen.getByText("Slower here")).toBeTruthy();
    expect(screen.getByText("Line 12")).toBeTruthy();
    expect(screen.getByText("Alice")).toBeTruthy();
    fireEvent.click(screen.getByText("Watch the trapdoor"));
    expect(onSelectItem).toHaveBeenCalledWith("l1");
  });

  it("renders no list when items are omitted (desktop bubbles stay the norm)", () => {
    renderPanel();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
