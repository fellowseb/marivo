import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import BlockingCuesPanel from "./blocking-cues-panel.component";
import { movementTrackId, type Track } from "./blocking-timeline.lib";
import type { MovementCueData } from "./blocking.models";

function movementTrack(subjectId: string, label: string, cues: Track["cues"]): Track {
  return {
    id: movementTrackId(subjectId),
    kind: "movement",
    subjectId,
    label,
    color: "#3b82f6",
    cues,
  };
}

function movementCue(
  id: string,
  trackId: string,
  startMs: number,
  durationMs: number,
  elementId: string,
) {
  const data: MovementCueData = {
    elementId,
    from: { xMm: 1000, yMm: 2000, rotationDeg: 0 },
    to: { xMm: 3000, yMm: 2000, rotationDeg: 0 },
  };
  return {
    id,
    trackId,
    startMs,
    durationMs,
    kind: "movement" as const,
    data: data as unknown as Record<string, unknown>,
    editable: true,
  };
}

function renderPanel(overrides: Partial<Parameters<typeof BlockingCuesPanel>[0]> = {}) {
  const props = {
    movementTracks: [
      movementTrack("el-1", "DORANTE", [
        movementCue("cue-1", movementTrackId("el-1"), 0, 2000, "el-1"),
      ]),
      movementTrack("el-2", "Table", [
        movementCue("cue-2", movementTrackId("el-2"), 1000, 3000, "el-2"),
      ]),
    ],
    lineTracks: [],
    playheadMs: 1500,
    gridMs: 500,
    stageElements: [
      { id: "el-1", label: "DORANTE" },
      { id: "el-2", label: "Table" },
      { id: "el-3", label: "Chair" },
    ],
    selectedCueId: null,
    onSelectCue: vi.fn(),
    onAddMovement: vi.fn(),
    onCueRangeChange: vi.fn(),
    onDeleteCue: vi.fn(),
    onRestoreTiming: vi.fn(),
    pinFollowers: false,
    onPinFollowersChange: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<BlockingCuesPanel {...props} />);
  return props;
}

describe("BlockingCuesPanel (#249)", () => {
  afterEach(() => cleanup());

  it("lists all cues active at the playhead, from every track (not tied to a selection)", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: /DORANTE/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Table/ })).toBeTruthy();
  });

  it("Add defaults to the first element without a cue at the playhead (combobox, #211)", () => {
    const props = renderPanel();
    // el-1 and el-2 have active cues at 1500ms, so only Chair is addable
    const add = screen.getByRole("button", { name: "Add" }) as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(props.onAddMovement).toHaveBeenCalledWith("el-3");
  });

  it("the combobox lists the elements addable at the playhead and Add uses the chosen one", () => {
    const props = renderPanel({ playheadMs: 5000 });
    // no cue is active at 5000: nothing listed, all three elements addable
    expect(screen.getByText("No cue at this timestamp")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cue to add for…" }));
    fireEvent.click(screen.getByRole("option", { name: /Table/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(props.onAddMovement).toHaveBeenCalledWith("el-2");
  });

  it("disables Add when every element already has a cue at the playhead", () => {
    renderPanel({
      stageElements: [
        { id: "el-1", label: "DORANTE" },
        { id: "el-2", label: "Table" },
      ],
    });
    expect(screen.getByText("All elements have a cue here")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("clicking a cue row selects it", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /DORANTE/ }));
    expect(props.onSelectCue).toHaveBeenCalledWith("cue-1");
  });

  it("cue rows show their range in seconds with centiseconds, not ms (#249)", () => {
    renderPanel();
    // cue-1 is 0..2000ms at playhead 1500
    expect(screen.getByText("0.00–2.00 s")).toBeTruthy();
    expect(screen.queryByText(/ms/)).toBeNull();
  });

  it("shows the selected cue's editable type/from/to properties in seconds with centiseconds, like the Playback panel (#249)", () => {
    const props = renderPanel({ selectedCueId: "cue-1" });
    // properties of the selected cue
    expect(screen.getByText("Movements")).toBeTruthy(); // type
    const from = screen.getByLabelText("From (s)") as HTMLInputElement;
    const to = screen.getByLabelText("To (s)") as HTMLInputElement;
    // cue-1: 0..2000ms -> "0.00" / "2.00" (same digits + unit as the playback panel)
    expect(from.value).toBe("0.00");
    expect(to.value).toBe("2.00");
    expect(from.step).toBe("0.5"); // grid 500ms expressed in s
    fireEvent.change(to, { target: { value: "5.00" } });
    expect(props.onCueRangeChange).toHaveBeenCalledWith("cue-1", { endMs: 5000 }, false);
    fireEvent.change(from, { target: { value: "1.00" } });
    expect(props.onCueRangeChange).toHaveBeenCalledWith("cue-1", { startMs: 1000 }, false);
  });

  it("deletes a cue via the Delete button at the far right of its list row (#249)", () => {
    const props = renderPanel({ selectedCueId: "cue-2" });
    const row = screen.getByRole("button", { name: /Table/ }).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
    expect(props.onDeleteCue).toHaveBeenCalledWith("cue-2");
  });
});

describe("BlockingCuesPanel lineAudio cues (#211)", () => {
  afterEach(() => cleanup());
  const lineTrack: Track = {
    id: "track-line-c1",
    kind: "lineAudio",
    subjectId: "c1",
    label: "DORANTE",
    color: "#9ca3af",
    cues: [
      {
        id: "cue-line-l1",
        trackId: "track-line-c1",
        startMs: 5000,
        durationMs: 3000,
        kind: "lineAudio",
        data: { lineId: "l1", characters: ["c1"] },
        editable: true,
        timingSource: "wpm",
      },
    ],
  };

  it("line cues are always editable from/to (first edit flips them to manual) and have no delete control in their row", () => {
    renderPanel({ lineTracks: [lineTrack], playheadMs: 6000, selectedCueId: "cue-line-l1" });
    expect((screen.getByLabelText("From (s)") as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText("To (s)") as HTMLInputElement).disabled).toBe(false);
    const row = screen.getByRole("button", { name: /DORANTE/ }).closest("li")!;
    expect(within(row).queryByRole("button", { name: "Delete" })).toBeNull();
  });

  it("shows the Timing row and an icon-only Restore auto button only for a manual line cue", () => {
    const manual: Track = {
      ...lineTrack,
      cues: [{ ...lineTrack.cues[0], editable: true, timingSource: "manual" }],
    };
    const props = renderPanel({
      lineTracks: [manual],
      playheadMs: 6000,
      selectedCueId: "cue-line-l1",
    });
    expect(screen.getByText("Manual")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /restore auto/i }));
    expect(props.onRestoreTiming).toHaveBeenCalledWith("cue-line-l1");
  });

  it("shows Auto (WPM) for a wpm line cue, without the restore button", () => {
    renderPanel({ lineTracks: [lineTrack], playheadMs: 6000, selectedCueId: "cue-line-l1" });
    expect(screen.getByText("Auto (WPM)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /restore auto/i })).toBeNull();
  });

  it("reports from/to edits for line cues", () => {
    const props = renderPanel({
      lineTracks: [lineTrack],
      playheadMs: 6000,
      selectedCueId: "cue-line-l1",
    });
    fireEvent.change(screen.getByLabelText("From (s)"), { target: { value: "6.5" } });
    expect(props.onCueRangeChange).toHaveBeenCalledWith("cue-line-l1", { startMs: 6500 }, false);
  });
});

describe("BlockingCuesPanel duration row, drag preview, pin checkbox (#211)", () => {
  afterEach(() => cleanup());
  const lineTrack: Track = {
    id: "track-line-c1",
    kind: "lineAudio",
    subjectId: "c1",
    label: "DORANTE",
    color: "#9ca3af",
    cues: [
      {
        id: "cue-line-l1",
        trackId: "track-line-c1",
        startMs: 5000,
        durationMs: 3000,
        kind: "lineAudio",
        data: { lineId: "l1", characters: ["c1"] },
        editable: true,
        timingSource: "manual",
      },
    ],
  };

  it("shows the computed duration and mirrors the drag preview live", () => {
    renderPanel({
      lineTracks: [lineTrack],
      playheadMs: 6000,
      selectedCueId: "cue-line-l1",
      dragPreview: { cueId: "cue-line-l1", startMs: 5000, durationMs: 4500 },
    });
    expect(screen.getByText("4.50 s")).toBeTruthy();
    expect((screen.getByLabelText("To (s)") as HTMLInputElement).value).toBe("9.50");
  });

  it("shows the pin-followers checkbox for line cues and reports changes", () => {
    const props = renderPanel({
      lineTracks: [lineTrack],
      playheadMs: 6000,
      selectedCueId: "cue-line-l1",
      pinFollowers: false,
    });
    const cb = screen.getByLabelText(/pin following cues/i) as HTMLInputElement;
    fireEvent.click(cb);
    expect(props.onPinFollowersChange).toHaveBeenCalledWith(true);
  });
});
