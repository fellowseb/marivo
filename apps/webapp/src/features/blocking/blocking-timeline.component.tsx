import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Cue, Track } from "./blocking.models";
import { MAX_CANVAS_WIDTH_PX, TIMELINE_GRID_MS } from "./blocking.config";
import {
  CUE_HANDLE_PX,
  cueEdgeAt,
  cuesInWindow,
  msAtCanvasX,
  resizeCueLeft,
  resizeCueRight,
  timelineDurationMs,
} from "./blocking-timeline.lib";
import styles from "./blocking-timeline.module.css";

const TRACK_HEIGHT_PX = 20;
const RULER_HEIGHT_PX = 20;
const GROUP_HEADER_PX = 18;
/** band above the ruler where line labels are drawn */
const LINE_BAND_PX = 24;
/** left gutter with group + track labels, in px */
const LABEL_GUTTER_PX = 110;
/** below this cue width (px), the label is hidden */
const MIN_LABEL_PX = 48;
/** max label width (px), even for wide cues */
const MAX_LABEL_PX = 220;
/** half-width of the grab zone around the red playhead line, in px */
const PLAYHEAD_HIT_PX = 8;

interface BlockingTimelineProps {
  tracks: Track[];
  playheadMs: number;
  selectedCueId: string | null;
  onSelectCue: (cueId: string | null) => void;
  /** committed on pointer-up after an edge drag: (cueId, edge, target ms, bypass snap) */
  onCueResize: (cueId: string, edge: "left" | "right", ms: number, bypass: boolean) => void;
  /** pointer-down anywhere in the time area: seek the playhead to that timestamp */
  onSeek?: (ms: number) => void;
  /** snap/ruler grid step in ms, adapted to the current zoom (resolution) */
  gridMs?: number;
  /** visible time window — only cues intersecting it are drawn (perf) */
  windowStartMs: number;
  windowEndMs: number;
  /** line labels keyed by line id, drawn on the line band at their lineAudio cue position */
  lineLabels?: Map<string, { text: string; speaker: string | null }>;
  /** ref to the horizontal scroller, synced with the script strip */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (scrollLeft: number, clientWidth: number) => void;
}

interface DragState {
  cueId: string;
  edge: "left" | "right";
  ms: number;
  bypass: boolean;
  /** clientX at pointer-down: a click without movement must not resize */
  startClientX: number;
}

/**
 * Timeline (#249): two track groups (Lines, Movements), one track per subject
 * with its label in a left gutter, cues as rectangles on a raw 2D canvas.
 * Click a cue to select it (inspector panel); each editable cue has visible
 * handles at its left/right ends — drag one to resize (snapped to the grid
 * unless Shift is held). The canvas is
 * viewport-sized (never the whole timeline) and only the window around the
 * playhead is painted; the playhead stays centered.
 */
export function BlockingTimeline(props: BlockingTimelineProps) {
  const { t } = useTranslation("blocking");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = props.scrollRef;
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  // group tracks: Lines (lineAudio) first, then Movements
  const groups: { kind: Track["kind"]; label: string; tracks: Track[] }[] = [
    {
      kind: "lineAudio",
      label: t("timeline.groupLines"),
      tracks: props.tracks.filter((tr) => tr.kind === "lineAudio"),
    },
    {
      kind: "movement",
      label: t("timeline.groupMovements"),
      tracks: props.tracks.filter((tr) => tr.kind === "movement"),
    },
  ].filter((g) => g.tracks.length > 0);

  // row y-offset of each track within the canvas (below line band + ruler)
  const trackRowY = (trackId: string): number => {
    let y = LINE_BAND_PX + RULER_HEIGHT_PX;
    for (const group of groups) {
      y += GROUP_HEADER_PX;
      for (const track of group.tracks) {
        if (track.id === trackId) return y;
        y += TRACK_HEIGHT_PX;
      }
    }
    return y;
  };

  // hit-test: cue at canvas coords (x, y), plus which resize handle (if any)
  // is under the pointer — handles are a CUE_HANDLE_PX zone around each end
  const hitTest = (
    x: number,
    y: number,
  ): { cue: Cue; track: Track; edge: "left" | "right" | null } | null => {
    if (x < LABEL_GUTTER_PX) return null;
    const startMs = props.windowStartMs;
    const endMs = Math.max(props.windowEndMs, startMs + 1);
    const canvas = canvasRef.current;
    // same mapping as the paint pass: the time area starts after the gutter
    const pxPerMs = ((canvas?.width ?? 800) - LABEL_GUTTER_PX) / (endMs - startMs);
    for (const group of groups) {
      for (const track of group.tracks) {
        const rowY = trackRowY(track.id);
        if (y < rowY || y > rowY + TRACK_HEIGHT_PX) continue;
        for (const cue of cuesInWindow(track, startMs, endMs)) {
          const x0 = LABEL_GUTTER_PX + (cue.startMs - startMs) * pxPerMs;
          const x1 = LABEL_GUTTER_PX + (cue.startMs + cue.durationMs - startMs) * pxPerMs;
          const edge = cueEdgeAt(x, x0, x1, cue.editable);
          if (edge) return { cue, track, edge };
          if (x < x0 || x > x1) continue;
          return { cue, track, edge: null };
        }
      }
    }
    return null;
  };

  const canvasMs = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    // same mapping as the paint pass (time area starts after the gutter),
    // so the dragged handle stays exactly under the cursor
    return msAtCanvasX(
      clientX - rect.left,
      rect.width,
      LABEL_GUTTER_PX,
      props.windowStartMs,
      Math.max(props.windowEndMs, props.windowStartMs + 1),
    );
  };

  // seek to a clientX, clamped to the timeline; ignored in the label gutter
  const seekToClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (clientX - rect.left < LABEL_GUTTER_PX) return;
    const total = timelineDurationMs(props.tracks);
    props.onSeek?.(Math.max(0, Math.min(canvasMs(clientX), total)));
  };

  // canvas x of the red playhead line, using the paint mapping
  const playheadCanvasX = (): number | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const startMs = props.windowStartMs;
    const endMs = Math.max(props.windowEndMs, startMs + 1);
    const pxPerMs = (canvas.width - LABEL_GUTTER_PX) / (endMs - startMs);
    return LABEL_GUTTER_PX + (props.playheadMs - startMs) * pxPerMs;
  };

  // true while dragging the red playhead line: moving seeks smoothly
  const playheadDragRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitTest(x, y);
    const onHandle = Boolean(hit?.edge && hit.cue.editable);
    // grabbing the red playhead line (not a resize handle) starts a playhead
    // drag: moving left/right changes the timestamp smoothly
    const phX = playheadCanvasX();
    const onPlayhead =
      !onHandle && phX !== null && x >= LABEL_GUTTER_PX && Math.abs(x - phX) <= PLAYHEAD_HIT_PX;
    // clicking in the time area (ruler, line band, track rows, cue bodies)
    // seeks the playhead to that timestamp — EXCEPT on a resize handle:
    // grabbing a handle must not move the playhead (the handle zone sits
    // inside the cue edge, which would shift the timestamp)
    if (x >= LABEL_GUTTER_PX) {
      if (!onHandle) seekToClientX(e.clientX);
      canvas.setPointerCapture(e.pointerId);
    }
    if (onPlayhead) playheadDragRef.current = true;
    if (!hit) {
      props.onSelectCue(null);
      return;
    }
    props.onSelectCue(hit.cue.id);
    if (hit.edge && hit.cue.editable) {
      const d = {
        cueId: hit.cue.id,
        edge: hit.edge,
        ms: canvasMs(e.clientX),
        bypass: e.shiftKey,
        startClientX: e.clientX,
      };
      // pending drag only: no visual preview until the pointer actually
      // moves, so a plain click on a handle doesn't flash a smaller ghost
      dragRef.current = d;
      canvas.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pending = dragRef.current;
    if (pending) {
      // promote to a real drag only once the pointer has moved
      if (e.clientX === pending.startClientX) return;
      const d = { ...pending, ms: canvasMs(e.clientX), bypass: e.shiftKey };
      dragRef.current = d;
      setDrag(d);
      return;
    }
    // playhead drag: seek on every move, smoothly, until release
    if (playheadDragRef.current) seekToClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    playheadDragRef.current = false;
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    // a click on a handle without any movement (0px drag) must NOT resize —
    // the pointer-down position sits inside the handle zone, which would
    // otherwise shrink the cue
    if (d && e.clientX !== d.startClientX) props.onCueResize(d.cueId, d.edge, d.ms, d.bypass);
  };

  // hover tooltip: hit-test the lineAudio cues under the cursor (line band)
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!canvas || !container || !props.lineLabels) {
      setTooltip(null);
      return;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const x = e.clientX - canvasRect.left;
    const y = e.clientY - canvasRect.top;
    if (y < 0 || y > LINE_BAND_PX || x < LABEL_GUTTER_PX || x > canvasRect.width) {
      setTooltip(null);
      return;
    }
    const ms = canvasMs(e.clientX);
    const lineTrack = props.tracks.find((track) => track.kind === "lineAudio");
    const cue = lineTrack?.cues.find((c) => ms >= c.startMs && ms < c.startMs + c.durationMs);
    const label = cue ? props.lineLabels.get(cue.data?.lineId as string) : undefined;
    if (label) {
      setTooltip({
        x: e.clientX - containerRect.left + 12,
        y: e.clientY - containerRect.top + 12,
        text: label.speaker ? `${label.speaker} — ${label.text}` : label.text,
      });
    } else {
      setTooltip(null);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scroller = scrollRef?.current;
    const viewWidth = scroller?.clientWidth ?? 800;
    const width = Math.min(Math.max(50, Math.floor(viewWidth)), MAX_CANVAS_WIDTH_PX);
    const height =
      LINE_BAND_PX +
      RULER_HEIGHT_PX +
      groups.reduce((acc, g) => acc + GROUP_HEADER_PX + g.tracks.length * TRACK_HEIGHT_PX, 0);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    // map the visible ms window onto the viewport-sized canvas (time area only)
    const startMs = props.windowStartMs;
    const endMs = Math.max(props.windowEndMs, startMs + 1);
    const pxPerMs = (width - LABEL_GUTTER_PX) / (endMs - startMs);
    const toX = (ms: number) => LABEL_GUTTER_PX + (ms - startMs) * pxPerMs;

    const textColor =
      getComputedStyle(document.documentElement).getPropertyValue("--color-text").trim() || "#000";

    // label gutter background
    ctx.fillStyle = "rgba(128,128,128,0.08)";
    ctx.fillRect(0, 0, LABEL_GUTTER_PX, height);
    ctx.strokeStyle = "#888";
    ctx.beginPath();
    ctx.moveTo(LABEL_GUTTER_PX + 0.5, 0);
    ctx.lineTo(LABEL_GUTTER_PX + 0.5, height);
    ctx.stroke();

    // line labels in the band ABOVE the ruler, each at its lineAudio cue's
    // position; truncated with an ellipsis to the cue width, hidden when too
    // narrow, capped at MAX_LABEL_PX
    ctx.fillStyle = textColor;
    ctx.font = "14px sans-serif";
    for (const group of groups) {
      for (const track of group.tracks) {
        if (track.kind !== "lineAudio" || !props.lineLabels) continue;
        for (const cue of track.cues) {
          if (cue.startMs >= endMs || cue.startMs + cue.durationMs <= startMs) continue;
          const label = props.lineLabels.get(cue.data?.lineId as string);
          if (!label) continue;
          const x = toX(cue.startMs);
          const cueW = Math.max(4, cue.durationMs * pxPerMs);
          const labelW = Math.min(cueW - 4, MAX_LABEL_PX);
          if (labelW < MIN_LABEL_PX - 4) continue;
          let text = label.text;
          while (text.length > 1 && ctx.measureText(text + "…").width > labelW) {
            text = text.slice(0, -1);
          }
          if (text !== label.text) text += "…";
          ctx.fillText(text, x + 2, 17);
        }
      }
    }

    // ruler with grid marks (below the line band, time area only); the grid
    // step follows the zoom so marks stay readable, and labels go down to
    // centiseconds when zoomed in
    ctx.strokeStyle = "#888";
    ctx.fillStyle = "#888";
    ctx.font = "10px sans-serif";
    const gridStep = props.gridMs ?? TIMELINE_GRID_MS;
    const firstGrid = Math.ceil(startMs / gridStep) * gridStep;
    for (let ms = firstGrid; ms <= endMs; ms += gridStep) {
      const x = toX(ms);
      ctx.beginPath();
      ctx.moveTo(x, LINE_BAND_PX + RULER_HEIGHT_PX - 6);
      ctx.lineTo(x, LINE_BAND_PX + RULER_HEIGHT_PX);
      ctx.stroke();
      if (ms >= 0) {
        const label =
          ms % 1000 === 0 ? `${ms / 1000}s` : gridStep < 1000 ? `${(ms / 1000).toFixed(2)}s` : null;
        if (label) ctx.fillText(label, x + 2, LINE_BAND_PX + 10);
      }
    }

    // group headers + track rows + cues (only cues inside the window are painted)
    let y = LINE_BAND_PX + RULER_HEIGHT_PX;
    ctx.font = "bold 10px sans-serif";
    for (const group of groups) {
      ctx.fillStyle = textColor;
      ctx.fillText(group.label.toUpperCase(), 4, y + 12);
      y += GROUP_HEADER_PX;
      ctx.font = "11px sans-serif";
      for (const track of group.tracks) {
        // track row background
        ctx.fillStyle = "#DEDEDE";
        ctx.fillRect(LABEL_GUTTER_PX, y, width - LABEL_GUTTER_PX, TRACK_HEIGHT_PX - 2);
        // track label in the gutter, truncated
        ctx.fillStyle = textColor;
        let label = track.label;
        while (label.length > 1 && ctx.measureText(label + "…").width > LABEL_GUTTER_PX - 12) {
          label = label.slice(0, -1);
        }
        if (label !== track.label) label += "…";
        ctx.fillText(label, 4, y + 13);
        // cues
        for (const cue of track.cues) {
          if (cue.startMs >= endMs || cue.startMs + cue.durationMs <= startMs) continue;
          const x0 = toX(cue.startMs);
          const w = Math.max(2, cue.durationMs * pxPerMs);
          ctx.fillStyle = track.color;
          ctx.fillRect(x0, y + 4, w, TRACK_HEIGHT_PX - 10);
          // drag preview: the cue resized to the drag position; the handles
          // follow the previewed ends. The preview is NOT grid-snapped
          // (bypass=true) so the dragged edge stays exactly under the cursor;
          // the snap is applied on release (pointer-up commit), unless Shift
          let effX0 = x0;
          let effW = w;
          if (drag && drag.cueId === cue.id) {
            const previewTrack =
              drag.edge === "right"
                ? resizeCueRight(track, cue.id, drag.ms, gridStep, true)
                : resizeCueLeft(track, cue.id, drag.ms, gridStep, true);
            const previewCue = previewTrack.cues.find((c) => c.id === cue.id);
            if (previewCue) {
              ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
              ctx.fillRect(
                toX(previewCue.startMs),
                y + 4,
                Math.max(2, previewCue.durationMs * pxPerMs),
                TRACK_HEIGHT_PX - 10,
              );
              effX0 = toX(previewCue.startMs);
              effW = Math.max(2, previewCue.durationMs * pxPerMs);
            }
          }
          const selected = cue.id === props.selectedCueId;
          // selection outline — follows the drag preview while resizing
          if (selected) {
            ctx.strokeStyle = "#111827";
            ctx.lineWidth = 2;
            ctx.strokeRect(effX0, y + 4, effW, TRACK_HEIGHT_PX - 10);
            ctx.lineWidth = 1;
          }
          // resize handles, drawn ON TOP of the selection border: black when
          // the cue is selected so they cover the left/right border segments;
          // white bars with a dark outline otherwise (read-only lineAudio
          // cues have no handles)
          if (cue.editable) {
            const hy = y + 4;
            const hh = TRACK_HEIGHT_PX - 10;
            ctx.fillStyle = selected ? "#111827" : "#ffffff";
            for (const hx of [effX0 - CUE_HANDLE_PX / 2, effX0 + effW - CUE_HANDLE_PX / 2]) {
              ctx.fillRect(hx, hy, CUE_HANDLE_PX, hh);
              if (!selected) {
                ctx.strokeStyle = "#111827";
                ctx.lineWidth = 1;
                ctx.strokeRect(hx, hy, CUE_HANDLE_PX, hh);
              }
            }
          }
        }
        y += TRACK_HEIGHT_PX;
      }
    }

    // playhead (stays centered: the window is centered on it), full height
    const playheadX = toX(props.playheadMs);
    ctx.strokeStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();
  }, [
    props.tracks,
    props.playheadMs,
    props.windowStartMs,
    props.windowEndMs,
    props.gridMs,
    props.lineLabels,
    props.selectedCueId,
    drag,
    scrollRef,
    // groups derive from props.tracks + translations
    t,
  ]);

  // cursor feedback: ew-resize near cue handles and on the playhead line,
  // pointer over a cue
  const handleHoverCursor = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const hit = hitTest(x, e.clientY - rect.top);
    const phX = playheadCanvasX();
    const nearPlayhead =
      phX !== null && x >= LABEL_GUTTER_PX && Math.abs(x - phX) <= PLAYHEAD_HIT_PX;
    canvas.style.cursor = hit?.edge || nearPlayhead ? "ew-resize" : hit ? "pointer" : "default";
  };

  return (
    <div
      ref={containerRef}
      className={styles.container}
      aria-label={t("timeline.label")}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTooltip(null)}
    >
      <div
        ref={props.scrollRef}
        className={styles.tracksScroll}
        onScroll={(e) => props.onScroll?.(e.currentTarget.scrollLeft, e.currentTarget.clientWidth)}
      >
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onMouseMove={handleHoverCursor}
        />
      </div>
      {tooltip && (
        <div className={styles.tooltip} style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.text}
        </div>
      )}
    </div>
  );
}

export default BlockingTimeline;
