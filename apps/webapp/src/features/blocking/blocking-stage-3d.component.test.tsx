import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStage3d from "./blocking-stage-3d.component";
import { createEmptyStagePlanState } from "./stage-state.lib";

// jsdom has no canvas 2D context: the draw effect early-returns, so this
// smoke test covers the controls wiring; the zoom math is covered by
// stage-zoom.lib.test.ts and the 2D integration test.
describe("BlockingStage3d zoom controls (#360)", () => {
  afterEach(() => cleanup());

  it("renders the zoom controls and handles clicks without crashing", () => {
    render(<BlockingStage3d state={createEmptyStagePlanState("Acte I")} label="3D stage view" />);
    const zoomIn = screen.getByRole("button", { name: "Zoom in" });
    const zoomOut = screen.getByRole("button", { name: "Zoom out" });
    const reframe = screen.getByRole("button", { name: "Reframe (show all)" });
    fireEvent.click(zoomIn);
    fireEvent.click(zoomIn);
    fireEvent.click(zoomOut);
    fireEvent.click(reframe);
    // still mounted and interactive after the state updates
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "3D stage view" })).toBeTruthy();
  });
});
