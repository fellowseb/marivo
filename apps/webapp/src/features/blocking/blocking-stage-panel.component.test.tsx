import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStagePanel from "./blocking-stage-panel.component";

function renderPanel(overrides: Partial<Parameters<typeof BlockingStagePanel>[0]> = {}) {
  const props = {
    onOpenFloorplanLibrary: vi.fn(),
    onOpenFloorplanEdit: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<BlockingStagePanel {...props} />);
  return props;
}

describe("BlockingStagePanel (#307)", () => {
  afterEach(() => cleanup());

  it("renders the Floorplan title and a labelled 'Change…' button that opens the library", () => {
    const props = renderPanel();
    expect(screen.getByText("Floorplan")).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Change…" });
    expect(btn.textContent).toContain("Change…"); // text label, not icon-only
    fireEvent.click(btn);
    expect(props.onOpenFloorplanLibrary).toHaveBeenCalled();
  });

  it("hides the buttons when the user cannot write the stage", () => {
    renderPanel({ onOpenFloorplanLibrary: undefined, onOpenFloorplanEdit: undefined });
    expect(screen.queryByRole("button", { name: /Change…/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("the Edit button opens the floorplan editor (#308)", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(props.onOpenFloorplanEdit).toHaveBeenCalled();
  });
});
