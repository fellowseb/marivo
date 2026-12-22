import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingZoomControls from "./blocking-zoom-controls.component";

describe("BlockingZoomControls (#360)", () => {
  afterEach(() => cleanup());

  function renderControls() {
    const props = {
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onReframe: vi.fn(),
    };
    render(<BlockingZoomControls {...props} />);
    return props;
  }

  it("renders zoom in, zoom out and reframe buttons", () => {
    renderControls();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reframe (show all)" })).toBeTruthy();
  });

  it("calls the matching handler on each button", () => {
    const props = renderControls();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(props.onZoomIn).toHaveBeenCalledTimes(1);
    expect(props.onZoomOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(props.onZoomOut).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Reframe (show all)" }));
    expect(props.onReframe).toHaveBeenCalledTimes(1);
  });
});
