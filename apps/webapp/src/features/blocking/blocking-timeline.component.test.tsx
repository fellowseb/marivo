import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import BlockingTimeline from "./blocking-timeline.component";
import { movementTrackId } from "./blocking-timeline.lib";
import type { Track } from "./blocking.models";

// canvas 2D is unavailable in jsdom (the paint effect bails on getContext),
// so geometry is stubbed to make hit-testing and the seek mapping behave
// like in a browser: canvas 1000px wide, 110px label gutter, window 0..12000ms
function trackWithCue(): Track {
  const tid = movementTrackId("el-1");
  return {
    id: tid,
    kind: "movement",
    subjectId: "el-1",
    label: "DORANTE",
    color: "#3b82f6",
    cues: [
      {
        id: "cue-1",
        trackId: tid,
        startMs: 9000,
        durationMs: 2000,
        kind: "movement",
        editable: true,
        data: {
          elementId: "el-1",
          from: { xMm: 0, yMm: 0, rotationDeg: 0 },
          to: { xMm: 2000, yMm: 0, rotationDeg: 0 },
        },
      },
    ],
  };
}

function renderTimeline() {
  const props = {
    tracks: [trackWithCue()],
    playheadMs: 0,
    selectedCueId: null,
    onSelectCue: vi.fn(),
    onCueResize: vi.fn(),
    onSeek: vi.fn(),
    windowStartMs: 0,
    windowEndMs: 12000,
  };
  const utils = render(<BlockingTimeline {...props} />);
  const canvas = utils.container.querySelector("canvas") as HTMLCanvasElement;
  canvas.width = 1000; // the paint effect sets 50 in jsdom; hit-test reads this
  canvas.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 200,
      width: 1000,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  return { ...utils, canvas, props };
}

describe("BlockingTimeline seek on click (#249)", () => {
  afterEach(() => cleanup());

  // first track row spans y 62..82 (line band 24 + ruler 20 + group header 18).
  // cue 9000..11000ms maps to x0 = 110 + 9000*890/12000 = 777.5, x1 = 925.8
  it("clicking a cue seeks the playhead AND selects the cue", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 850, clientY: 72, pointerId: 1 });
    expect(props.onSelectCue).toHaveBeenCalledWith("cue-1");
    // seek ms = (850 - 110) / 890 * 12000
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((740 / 890) * 12000, 5);
    expect(props.onCueResize).not.toHaveBeenCalled();
  });

  it("clicking an empty part of a track row seeks and deselects the cue", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 72, pointerId: 1 });
    expect(props.onSelectCue).toHaveBeenCalledWith(null);
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((190 / 890) * 12000, 5);
  });

  it("clicking the label gutter does not seek", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 72, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled();
    expect(props.onSelectCue).toHaveBeenCalledWith(null);
  });

  it("seek is clamped to the timeline duration (last cue end = 11000)", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 990, clientY: 72, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledWith(11000);
  });
});

describe("BlockingTimeline scrub — click + drag without release (#249)", () => {
  afterEach(() => cleanup());

  // ruler band: y 24..44 (line band is y < 24); track row: y 62..82
  it("dragging on the ruler scrubs the playhead without release, and stops after release", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(1);
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((190 / 890) * 12000, 5);
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(2);
    expect(props.onSeek.mock.calls[1][0]).toBeCloseTo((490 / 890) * 12000, 5);
    fireEvent.pointerUp(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 700, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(2); // released: no more scrubbing
  });

  it("dragging on the line-labels band also scrubs", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 450, clientY: 10, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(2);
    expect(props.onSeek.mock.calls[1][0]).toBeCloseTo((340 / 890) * 12000, 5);
  });

  it("a pointer move without pointer down does not seek", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled();
  });

  it("dragging from a cue handle resizes instead of scrubbing", () => {
    const { canvas, props } = renderTimeline();
    // left handle zone of cue 9000..11000ms: x0 = 777.5, zone [773.5, 785.5]
    fireEvent.pointerDown(canvas, { clientX: 780, clientY: 72, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(1); // seek on pointer-down only
    fireEvent.pointerMove(canvas, { clientX: 900, clientY: 72, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(1); // no scrub while resizing
    fireEvent.pointerUp(canvas, { clientX: 900, clientY: 72, pointerId: 1 });
    expect(props.onCueResize).toHaveBeenCalledTimes(1);
    expect(props.onCueResize.mock.calls[0][0]).toBe("cue-1");
    expect(props.onCueResize.mock.calls[0][1]).toBe("left");
  });
});
