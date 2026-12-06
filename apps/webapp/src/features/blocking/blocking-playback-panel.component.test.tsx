import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingPlaybackPanel from "./blocking-playback-panel.component";
import { TIMELINE_ZOOM_LEVELS } from "./blocking.config";

function renderPanel(overrides: Partial<Parameters<typeof BlockingPlaybackPanel>[0]> = {}) {
  const props = {
    playing: false,
    playheadMs: 12345,
    onPlayPause: vi.fn(),
    onStop: vi.fn(),
    onJumpToLine: vi.fn(),
    onSeek: vi.fn(),
    pxPerMs: 0.05,
    zoomLevels: TIMELINE_ZOOM_LEVELS,
    onZoomChange: vi.fn(),
    ...overrides,
  };
  render(<BlockingPlaybackPanel {...props} />);
  return props;
}

describe("BlockingPlaybackPanel (#249)", () => {
  afterEach(() => cleanup());

  it("shows the timestamp at centisecond (1/100s) precision", () => {
    renderPanel({ playheadMs: 12345 });
    const input = screen.getByLabelText("Current timestamp in seconds") as HTMLInputElement;
    expect(input.value).toBe("12.35"); // 12345ms -> 12.35s, not rounded to 12s
  });

  it("editing the timestamp seeks to the exact ms on blur / Enter", () => {
    const props = renderPanel({ playheadMs: 0 });
    const input = screen.getByLabelText("Current timestamp in seconds");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "1.23" } });
    fireEvent.blur(input);
    expect(props.onSeek).toHaveBeenCalledWith(1230); // 1.23s -> 1230ms
    // Enter commits too
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "0.10" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onSeek).toHaveBeenCalledWith(100); // 1/100s precision
  });

  it("offers the resolution (zoom) levels and reports changes", () => {
    const props = renderPanel({ pxPerMs: 0.05 });
    const select = screen.getByLabelText("Resolution") as HTMLSelectElement;
    // one option per zoom level, labelled in ms per px (0.05 px/ms = 20 ms/px)
    expect(select.options.length).toBe(TIMELINE_ZOOM_LEVELS.length);
    expect(select.options[3].textContent).toBe("20 ms/px");
    expect(select.value).toBe("0.05");
    // the finest level reaches 1/100s: 4 px/ms = 0.25 ms/px
    expect(select.options[select.options.length - 1].textContent).toBe("0.25 ms/px");
    fireEvent.change(select, { target: { value: "4" } });
    expect(props.onZoomChange).toHaveBeenCalledWith(4);
  });
});
