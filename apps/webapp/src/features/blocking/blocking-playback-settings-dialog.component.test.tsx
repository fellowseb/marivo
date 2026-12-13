import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingPlaybackSettingsDialog from "./blocking-playback-settings-dialog.component";
import { TIMELINE_ZOOM_LEVELS } from "./blocking.config";

function renderDialog(
  overrides: Partial<Parameters<typeof BlockingPlaybackSettingsDialog>[0]> = {},
) {
  const props = {
    onClose: vi.fn(),
    pxPerMs: 0.05,
    zoomLevels: TIMELINE_ZOOM_LEVELS,
    onZoomChange: vi.fn(),
    wpm: 140,
    onWpmChange: vi.fn(),
    playbackSpeed: 1,
    playbackSpeeds: [0.25, 0.5, 1, 1.5, 2],
    onPlaybackSpeedChange: vi.fn(),
    ...overrides,
  };
  render(<BlockingPlaybackSettingsDialog {...props} />);
  return props;
}

describe("BlockingPlaybackSettingsDialog (#312)", () => {
  afterEach(() => cleanup());

  it("shows the dialog title and the three settings: resolution, wpm, speed", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "Playback settings" })).toBeTruthy();
    const resolution = screen.getByLabelText("Resolution") as HTMLSelectElement;
    expect(resolution.options.length).toBe(TIMELINE_ZOOM_LEVELS.length);
    expect(resolution.options[3].textContent).toBe("20 ms/px");
    expect(resolution.value).toBe("0.05");
    const wpm = screen.getByLabelText("Speech rate in words per minute") as HTMLInputElement;
    expect(wpm.value).toBe("140");
    const speed = screen.getByLabelText("Speed") as HTMLSelectElement;
    expect(speed.value).toBe("1");
  });

  it("reports resolution, wpm and speed changes", () => {
    const props = renderDialog();
    fireEvent.change(screen.getByLabelText("Resolution"), { target: { value: "4" } });
    expect(props.onZoomChange).toHaveBeenCalledWith(4);
    fireEvent.change(screen.getByLabelText("Speech rate in words per minute"), {
      target: { value: "180" },
    });
    expect(props.onWpmChange).toHaveBeenCalledWith(180);
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "2" } });
    expect(props.onPlaybackSpeedChange).toHaveBeenCalledWith(2);
  });

  it("closes on the Close button, on Escape and on backdrop click", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("disables the settings in movement-cue edit mode", () => {
    renderDialog({ disabled: true });
    expect((screen.getByLabelText("Resolution") as HTMLSelectElement).disabled).toBe(true);
    expect(
      (screen.getByLabelText("Speech rate in words per minute") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByLabelText("Speed") as HTMLSelectElement).disabled).toBe(true);
  });
});
