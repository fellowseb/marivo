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
    currentIndex: 1,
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
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });

  it("the Show annotations toggle reports changes (persisted by the caller)", () => {
    const props = renderPanel({ showAll: false });
    fireEvent.click(screen.getByText("Show annotations"));
    expect(props.onToggleShowAll).toHaveBeenCalledWith(true);
  });

  it("disables navigation and shows 'No annotations' when empty", () => {
    renderPanel({ count: 0, currentIndex: -1 });
    expect(screen.getByText("No annotations")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
