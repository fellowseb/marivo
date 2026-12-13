import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingTimeline from "./blocking-timeline.component";
import { movementTrackId } from "./blocking-timeline.lib";
import type { Track } from "./blocking.models";
import { TIMELINE_HAIRLINE_COLOR } from "./blocking.config";

// canvas 2D is unavailable in jsdom (the paint effect bails on getContext),
// so geometry is stubbed to make hit-testing and the seek mapping behave
// like in a browser: canvas 1000px wide, 164px label gutter, window 0..12000ms
// (time area = 1000-164 = 836px)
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

function renderTimeline(overrides: Record<string, unknown> = {}) {
  // a real scrollRef so the paint effect keeps sizing the canvas from the
  // scroller's (pinned) clientWidth even after state-triggered re-renders
  const scrollRef = { current: null as HTMLDivElement | null };
  const props = {
    tracks: [trackWithCue()],
    playheadMs: 0,
    selectedCueId: null,
    scrollRef,
    onSelectCue: vi.fn(),
    onCueResize: vi.fn(),
    onSeek: vi.fn(),
    onAddMovementCue: vi.fn(),
    windowStartMs: 0,
    windowEndMs: 12000,
    ...overrides,
  };
  const utils = render(<BlockingTimeline {...props} />);
  const canvas = utils.container.querySelector("canvas") as HTMLCanvasElement;
  // the paint effect sizes the canvas from the scroller's clientWidth (0 in
  // jsdom -> fallback); pin it so hit-testing uses 1000px like the rect mock
  const scroller = canvas.parentElement as HTMLDivElement;
  Object.defineProperty(scroller, "clientWidth", { value: 1000, configurable: true });
  // force a re-paint so the effect re-reads the pinned clientWidth (hit-testing
  // reads the CSS-px view size, not canvas.width, since the dpr sharpness fix)
  fireEvent.mouseMove(canvas, { clientX: 0, clientY: 0 });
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

  // first track row spans y 20..40 (directly below the 20px ruler).
  // cue 9000..11000ms maps to x0 = 164 + 9000*836/12000 = 791, x1 = 930.3
  it("clicking a cue selects it but does NOT seek (only the ruler seeks, #211)", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 850, clientY: 30, pointerId: 1 });
    expect(props.onSelectCue).toHaveBeenCalledWith("cue-1");
    expect(props.onSeek).not.toHaveBeenCalled();
    expect(props.onCueResize).not.toHaveBeenCalled();
  });

  it("clicking the ruler seeks the playhead", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 10, pointerId: 1 }); // y=10: ruler
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((136 / 836) * 12000, 5);
  });

  it("clicking an empty part of a track row does NOT seek — it starts two-click creation (#211)", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    expect(props.onSelectCue).toHaveBeenCalledWith(null);
    expect(props.onSeek).not.toHaveBeenCalled();
    expect(props.onAddMovementCue ?? vi.fn()).not.toHaveBeenCalled();
  });

  it("clicking the label gutter does not seek", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled();
    expect(props.onSelectCue).toHaveBeenCalledWith(null);
  });

  it("seek from the ruler is clamped to the timeline duration (last cue end = 11000)", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 990, clientY: 10, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledWith(11000);
  });
});

describe("BlockingTimeline two-click movement-cue creation (#211)", () => {
  afterEach(() => cleanup());
  // track row y 20..40; cue-1 at 9000..11000 (x 791..930); window 0..12000, 836px
  // x=300 -> 1951.7ms -> snapped 2000; x=600 -> 6258.9ms -> snapped 6500
  it("two clicks on the same track background create a cue spanning both snapped ends", () => {
    const onAddMovementCue = vi.fn();
    const { canvas } = renderTimeline({ onAddMovementCue });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).not.toHaveBeenCalled(); // first click only marks an end
    fireEvent.pointerDown(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).toHaveBeenCalledWith("el-1", 2000, 6500);
  });

  it("second click BEFORE the first one creates the same range (order-independent)", () => {
    const onAddMovementCue = vi.fn();
    const { canvas } = renderTimeline({ onAddMovementCue });
    fireEvent.pointerDown(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).toHaveBeenCalledWith("el-1", 2000, 6500);
  });

  it("ESC before the second click cancels the creation", () => {
    const onAddMovementCue = vi.fn();
    const { canvas } = renderTimeline({ onAddMovementCue });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerDown(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).not.toHaveBeenCalled();
  });

  it("clicking the ruler cancels a pending creation and seeks", () => {
    const onAddMovementCue = vi.fn();
    const { canvas, props } = renderTimeline({ onAddMovementCue });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    fireEvent.pointerDown(canvas, { clientX: 600, clientY: 10, pointerId: 1 }); // ruler
    expect(props.onSeek).toHaveBeenCalled();
    fireEvent.pointerDown(canvas, { clientX: 700, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).not.toHaveBeenCalled();
  });

  it("clicking a cue while a creation is pending cancels it", () => {
    const onAddMovementCue = vi.fn();
    const { canvas } = renderTimeline({ onAddMovementCue });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    fireEvent.pointerDown(canvas, { clientX: 850, clientY: 30, pointerId: 1 }); // on cue-1
    fireEvent.pointerDown(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(onAddMovementCue).not.toHaveBeenCalled();
  });
});

describe("BlockingTimeline ruler hover (#211)", () => {
  afterEach(() => cleanup());

  it("hovering the ruler paints no background band and keeps the second labels in the hairline color", () => {
    const calls: { method: string; args: unknown[] }[] = [];
    const fakeCtx = new Proxy(
      {},
      {
        get:
          (_t, prop) =>
          (...args: unknown[]) => {
            calls.push({ method: String(prop), args });
            return prop === "measureText" ? { width: 10 } : undefined;
          },
        set: (_t, prop, v) => {
          calls.push({ method: `set:${String(prop)}`, args: [v] });
          return true;
        },
      },
    );
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
    try {
      const { canvas } = renderTimeline();
      // move over the ruler (y=10 < RULER_HEIGHT_PX=20): repaint with hover
      fireEvent.mouseMove(canvas, { clientX: 300, clientY: 10 });
      // no translucent band over the ruler: no fillRect at y=0 with ruler height
      expect(
        calls.some((c) => c.method === "fillRect" && c.args[1] === 0 && c.args[3] === 20),
      ).toBe(false);
      // the second labels of the hover pass are painted with the full
      // hairline color, not a translucent hover leftover
      const labelIdx = calls.findLastIndex(
        (c) => c.method === "fillText" && /^\d+s$/.test(String(c.args[0])),
      );
      expect(labelIdx).toBeGreaterThan(-1);
      const lastFill = calls
        .slice(0, labelIdx)
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => c.method === "set:fillStyle")
        .pop();
      expect(lastFill?.c.args[0]).toBe(TIMELINE_HAIRLINE_COLOR);
      // the live timestamp at the mouse position is painted next to the
      // hover hairline: clientX=300 on a 1000px canvas / 0..12000ms window
      // => ms = (300-164)/836*12000 = 1951.7 -> "1.95s" at x = 300.5+4
      const hoverLabel = calls.findLast((c) => c.method === "fillText" && c.args[0] === "1.95s");
      expect(hoverLabel).toBeTruthy();
      expect(hoverLabel!.args[1]).toBeCloseTo(304.5, 5);
      expect(hoverLabel!.args[2]).toBe(10);
      // near the right edge the label flips to the left of the hairline:
      // clientX=995 => ms = (995-164)/836*12000 = 11928.2 -> "11.93s" at x = 995.5-4-10 (mock width 10)
      fireEvent.mouseMove(canvas, { clientX: 995, clientY: 10 });
      const edgeLabel = calls.findLast((c) => c.method === "fillText" && c.args[0] === "11.93s");
      expect(edgeLabel).toBeTruthy();
      expect(edgeLabel!.args[1]).toBeCloseTo(981.5, 5);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("BlockingTimeline HiDPI sharpness (#211)", () => {
  afterEach(() => cleanup());

  it("scales the backing store by devicePixelRatio but keeps CSS-px layout and hit-testing", () => {
    const original = window.devicePixelRatio;
    Object.defineProperty(window, "devicePixelRatio", { value: 2, configurable: true });
    try {
      const { canvas, props } = renderTimeline();
      // backing store is 2x, the element stays 1000 CSS px wide
      expect(canvas.width).toBe(2000);
      expect(canvas.style.width).toBe("1000px");
      // hit-testing still maps in CSS px: cue-1 spans 9000..11000ms => x 791..930.3
      fireEvent.pointerDown(canvas, { clientX: 850, clientY: 30, pointerId: 1 });
      expect(props.onSelectCue).toHaveBeenCalledWith("cue-1");
    } finally {
      Object.defineProperty(window, "devicePixelRatio", {
        value: original,
        configurable: true,
      });
    }
  });
});

describe("BlockingTimeline gutter names (#249)", () => {
  afterEach(() => cleanup());

  it("paints track names in the gutter at x=18 after a cue-kind glyph, in a final pass after the playhead (#211)", () => {
    // record all 2D context calls (jsdom has no canvas impl)
    const calls: { method: string; args: unknown[] }[] = [];
    const fakeCtx = new Proxy(
      {},
      {
        get:
          (_t, prop) =>
          (...args: unknown[]) => {
            calls.push({ method: String(prop), args });
            return prop === "measureText" ? { width: 10 } : undefined;
          },
        set: (_t, prop, v) => {
          calls.push({ method: `set:${String(prop)}`, args: [v] });
          return true;
        },
      },
    );
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
    try {
      renderTimeline();
      const nameCalls = calls.filter((c) => c.method === "fillText" && c.args[1] === 18);
      expect(nameCalls.some((c) => c.args[0] === "DORANTE")).toBe(true);
      // the movement cue-kind glyph (start dot = filled arc) is painted in
      // front of the name, at gutter x=4
      const nameIdx = calls.findIndex((c) => c.method === "fillText" && c.args[1] === 18);
      const iconIdx = calls.findIndex(
        (c) => c.method === "arc" && c.args[0] === 4 + 1.6 && c.args[2] === 1.4,
      );
      expect(iconIdx).toBeGreaterThan(-1);
      expect(iconIdx).toBeLessThan(nameIdx);
      const blackSet = calls.findIndex(
        (c) => c.method === "set:fillStyle" && c.args[0] === "#000000",
      );
      expect(blackSet).toBeGreaterThan(-1);
      expect(blackSet).toBeLessThan(nameIdx);
      const playheadIdx = calls.findIndex((c) => c.method === "stroke" && c.args.length === 0);
      expect(nameIdx).toBeGreaterThan(playheadIdx);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("BlockingTimeline playhead drag (#249)", () => {
  afterEach(() => cleanup());

  // playheadMs=0 on window 0..12000, canvas 1000px, gutter 164 => playhead x=164
  it("dragging the red playhead line seeks smoothly on every move, and stops after release", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 166, clientY: 10, pointerId: 1 }); // on the line (hit zone 8px)
    expect(props.onSeek).toHaveBeenCalledTimes(1);
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((2 / 836) * 12000, 5);
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(2);
    expect(props.onSeek.mock.calls[1][0]).toBeCloseTo((436 / 836) * 12000, 5);
    fireEvent.pointerMove(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(3);
    expect(props.onSeek.mock.calls[2][0]).toBeCloseTo((136 / 836) * 12000, 5);
    fireEvent.pointerUp(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 700, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(3); // released: no more dragging
  });

  it("grabbing the playhead over a cue body drags the playhead, not the cue", () => {
    // playhead at 10000ms => x = 164 + 10000*836/12000 = 860.7, inside the cue body (791..930.3)
    const { canvas, props } = renderTimeline({ playheadMs: 10000 });
    fireEvent.pointerDown(canvas, { clientX: 858, clientY: 30, pointerId: 1 });
    // pointer-down on a track row no longer seeks (ruler-only seek, #211);
    // the drag scrubs on move
    fireEvent.pointerMove(canvas, { clientX: 400, clientY: 30, pointerId: 1 });
    expect(props.onSeek).toHaveBeenCalledTimes(1);
    expect(props.onSeek.mock.calls[0][0]).toBeCloseTo((236 / 836) * 12000, 5);
    fireEvent.pointerUp(canvas, { clientX: 400, clientY: 30, pointerId: 1 });
    expect(props.onCueResize).not.toHaveBeenCalled();
  });

  it("clicking a track row away from the playhead starts two-click creation, no seek (#211)", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled(); // track rows no longer seek
    expect(props.onAddMovementCue).not.toHaveBeenCalled(); // one click only marks an end
  });

  it("a pointer move without pointer down does not seek", () => {
    const { canvas, props } = renderTimeline();
    fireEvent.pointerMove(canvas, { clientX: 600, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled();
  });

  it("grabbing a cue handle does NOT seek (no timestamp change) and drags resize the cue", () => {
    // playhead at 0 (x=164); left handle zone of cue 9000..11000ms (x0=791): [787, 799]
    const { canvas, props } = renderTimeline();
    fireEvent.pointerDown(canvas, { clientX: 793, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled(); // handle grab must not move the playhead
    fireEvent.pointerMove(canvas, { clientX: 900, clientY: 30, pointerId: 1 });
    expect(props.onSeek).not.toHaveBeenCalled(); // no playhead drag while resizing
    fireEvent.pointerUp(canvas, { clientX: 900, clientY: 30, pointerId: 1 });
    expect(props.onCueResize).toHaveBeenCalledTimes(1);
    expect(props.onCueResize.mock.calls[0][0]).toBe("cue-1");
    expect(props.onCueResize.mock.calls[0][1]).toBe("left");
  });
});

describe("BlockingTimeline wheel scrub (#211)", () => {
  afterEach(() => cleanup());
  it("horizontal wheel scrubs the playhead by deltaPx / pxPerMs", () => {
    const onScrub = vi.fn();
    const { canvas } = renderTimeline({ onScrub, windowStartMs: 0, windowEndMs: 12000 });
    // canvas 1000px wide, gutter 164 -> (1000-164)/12000 px per ms
    fireEvent.wheel(canvas, { deltaX: 89, deltaY: 0 });
    expect(onScrub).toHaveBeenCalledWith(89 / (836 / 12000));
  });

  it("vertical wheel also scrubs (dominant axis wins) and is preventDefaulted", () => {
    const onScrub = vi.fn();
    const { canvas } = renderTimeline({ onScrub, windowStartMs: 0, windowEndMs: 12000 });
    const ev = new WheelEvent("wheel", {
      deltaX: 10,
      deltaY: 120,
      bubbles: true,
      cancelable: true,
    });
    canvas.dispatchEvent(ev);
    expect(onScrub).toHaveBeenCalledWith(120 / (836 / 12000));
    expect(ev.defaultPrevented).toBe(true);
  });

  it("line deltaMode is converted to px", () => {
    const onScrub = vi.fn();
    const { canvas } = renderTimeline({ onScrub, windowStartMs: 0, windowEndMs: 12000 });
    fireEvent.wheel(canvas, { deltaX: 0, deltaY: 3, deltaMode: 1 });
    expect(onScrub).toHaveBeenCalledWith((3 * 16) / (836 / 12000));
  });
});

describe("BlockingTimeline drag preview + pin modifier (#211)", () => {
  afterEach(() => cleanup());
  it("emits the live snapped range while dragging and clears it on release; pin flag follows the configured modifier", () => {
    const onDragPreview = vi.fn();
    const onCueResize = vi.fn();
    const { canvas } = renderTimeline({ onDragPreview, onCueResize, pinModifier: "alt" });
    // cue-1 spans 9000..11000ms; canvas 1000px, gutter 164, window 0..12000 -> 836px/12000ms
    const xRight = 164 + 11000 * (836 / 12000); // ~930: right handle zone
    const xEnd = 164 + 12000 * (836 / 12000); // 1000: 12000ms
    fireEvent.pointerDown(canvas, { clientX: xRight, clientY: 30, pointerId: 1, altKey: true });
    fireEvent.pointerMove(canvas, { clientX: xEnd, pointerId: 1, altKey: true });
    // preview emitted with the range that pointer-up will commit: end 12000 -> duration 3000
    expect(onDragPreview).toHaveBeenCalledWith("cue-1", { startMs: 9000, durationMs: 3000 });
    fireEvent.pointerUp(canvas, { clientX: xEnd, pointerId: 1, altKey: true });
    expect(onCueResize.mock.calls[0][0]).toBe("cue-1");
    expect(onCueResize.mock.calls[0][1]).toBe("right");
    expect(onCueResize.mock.calls[0][2]).toBeCloseTo(12000, 5);
    expect(onCueResize.mock.calls[0][3]).toBe(false);
    expect(onCueResize.mock.calls[0][4]).toBe(true);
    expect(onDragPreview).toHaveBeenLastCalledWith("cue-1", null);
  });
});

describe("BlockingTimeline playback + time overlay (#312)", () => {
  afterEach(() => cleanup());

  it("renders no playback overlay when no onPlayPause is given", () => {
    renderTimeline();
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("renders play/pause, stop, prev/next line buttons that call their handlers", () => {
    const onPlayPause = vi.fn();
    const onStop = vi.fn();
    const onPreviousLine = vi.fn();
    const onNextLine = vi.fn();
    renderTimeline({ onPlayPause, onStop, onPreviousLine, onNextLine, playing: false });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPlayPause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Previous line" }));
    expect(onPreviousLine).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Next line" }));
    expect(onNextLine).toHaveBeenCalledTimes(1);
  });

  it("play button shows the pushed state while playing and all buttons are disabled in edit mode", () => {
    renderTimeline({ onPlayPause: vi.fn(), playing: true, playbackDisabled: true });
    const play = screen.getByRole("button", { name: "Pause" });
    expect(play.getAttribute("aria-pressed")).toBe("true");
    expect((play as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Stop" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the current time in seconds next to the playhead and seeks on edit (blur / Enter)", () => {
    const onSeek = vi.fn();
    renderTimeline({ playheadMs: 12345, onSeek });
    const input = screen.getByLabelText("Current timestamp in seconds") as HTMLInputElement;
    expect(input.value).toBe("12.35"); // 12345ms -> 12.35s at centisecond precision
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "1.23" } });
    fireEvent.blur(input);
    expect(onSeek).toHaveBeenCalledWith(1230); // 1.23s -> 1230ms
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "0.10" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSeek).toHaveBeenCalledWith(100);
  });

  it("clamps a negative typed time to 0", () => {
    const onSeek = vi.fn();
    renderTimeline({ playheadMs: 0, onSeek });
    const input = screen.getByLabelText("Current timestamp in seconds");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.blur(input);
    expect(onSeek).toHaveBeenCalledWith(0);
  });

  it("places the time input so its right border sits exactly on the playhead", () => {
    renderTimeline({ playheadMs: 6000 });
    const input = screen.getByLabelText("Current timestamp in seconds") as HTMLInputElement;
    // force a re-render after the paint effect has pinned the canvas width to 1000px
    fireEvent.focus(input);
    // canvas 1000px, gutter 164, window 0..12000 -> playhead x = 164 + 6000*836/12000 = 582
    // input is 64px wide -> left = 582 - 64 = 518, so its right border lands on the playhead
    expect(input.style.left).toBe("518px");
  });

  it("renders a settings cog next to Next line when onOpenPlaybackSettings is given, and calls it", () => {
    const onOpenPlaybackSettings = vi.fn();
    renderTimeline({ onPlayPause: vi.fn(), onOpenPlaybackSettings });
    const cog = screen.getByRole("button", { name: "Playback settings" });
    fireEvent.click(cog);
    expect(onOpenPlaybackSettings).toHaveBeenCalledTimes(1);
  });

  it("hides the settings cog when no onOpenPlaybackSettings is given", () => {
    renderTimeline({ onPlayPause: vi.fn() });
    expect(screen.queryByRole("button", { name: "Playback settings" })).toBeNull();
  });
});
