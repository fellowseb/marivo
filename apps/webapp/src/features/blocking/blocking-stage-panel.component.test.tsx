import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStagePanel from "./blocking-stage-panel.component";

function renderPanel(overrides: Partial<Parameters<typeof BlockingStagePanel>[0]> = {}) {
  const props = {
    onOpenFloorplanLibrary: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<BlockingStagePanel {...props} />);
  return props;
}

describe("BlockingStagePanel (#307)", () => {
  afterEach(() => cleanup());

  it("renders the Stage title and a labelled 'Change floorplan…' button that opens the library", () => {
    const props = renderPanel();
    expect(screen.getByText("Stage")).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Change floorplan…" });
    expect(btn.textContent).toContain("Change floorplan…"); // text label, not icon-only
    fireEvent.click(btn);
    expect(props.onOpenFloorplanLibrary).toHaveBeenCalled();
  });

  it("hides the button when the user cannot write the stage", () => {
    renderPanel({ onOpenFloorplanLibrary: undefined });
    expect(screen.queryByRole("button", { name: /Change floorplan/ })).toBeNull();
  });
});
