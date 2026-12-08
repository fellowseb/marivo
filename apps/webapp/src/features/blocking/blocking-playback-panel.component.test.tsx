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
    wpm: 140,
    onWpmChange: vi.fn(),
    playbackSpeed: 1,
    playbackSpeeds: [0.25, 0.5, 1, 1.5, 2],
    onPlaybackSpeedChange: vi.fn(),
    timingSource: "wpm" as const,
    onTimingSourceChange: vi.fn(),
    wpmCueCount: 0,
    onApplyTimingSourceToAll: vi.fn(),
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

describe("BlockingPlaybackPanel WPM / speed / timing source (#211)", () => {
  afterEach(() => cleanup());
  it("reports WPM changes and speed changes", () => {
    const props = renderPanel();
    const wpm = screen.getByLabelText("Speech rate in words per minute") as HTMLInputElement;
    fireEvent.change(wpm, { target: { value: "180" } });
    expect(props.onWpmChange).toHaveBeenCalledWith(180);
    const speed = screen.getByLabelText("Speed") as HTMLSelectElement;
    fireEvent.change(speed, { target: { value: "2" } });
    expect(props.onPlaybackSpeedChange).toHaveBeenCalledWith(2);
  });

  it("offers the default timing source and shows apply-to-all only when wpm cues exist", () => {
    const props = renderPanel({ wpmCueCount: 3 });
    const select = screen.getByLabelText("Default timing") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "manual" } });
    expect(props.onTimingSourceChange).toHaveBeenCalledWith("manual");
    const apply = screen.getByRole("button", { name: /Apply to all/ });
    fireEvent.click(apply);
    expect(props.onApplyTimingSourceToAll).toHaveBeenCalled();
  });

  it("hides apply-to-all when no wpm cues exist", () => {
    renderPanel({ wpmCueCount: 0 });
    expect(screen.queryByRole("button", { name: /Apply to all/ })).toBeNull();
  });
});
