import { useEffect, useRef, useState } from "react";
import { modifierActive, type Modifier } from "./blocking-modifiers.lib";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import type { Cue, Track } from "./blocking.models";
import { MAX_CANVAS_WIDTH_PX, TIMELINE_GRID_MS, TIMELINE_HAIRLINE_COLOR } from "./blocking.config";
import { currentLineColors } from "./blocking-colors.lib";
import {
  CUE_HANDLE_PX,
  cueEdgeAt,
  cuesInWindow,
  currentLineAudioCue,
  formatMsAsSeconds,
  msAtCanvasX,
  resizeCueLeft,
  resizeCueRight,
  timelineDurationMs,
  MIN_CUE_MS,
  paintCueKindIcon,
  snapMs,
} from "./blocking-timeline.lib";
import styles from "./blocking-timeline.module.css";

const TRACK_HEIGHT_PX = 20;
const RULER_HEIGHT_PX = 20;
/**
 * left gutter with track labels, in px — wide enough for the playback-controls
 * overlay (play/pause, stop, prev/next line) at its top (#312)
 */
const LABEL_GUTTER_PX = 164;
/** half-width of the grab zone around the red playhead line, in px */
const PLAYHEAD_HIT_PX = 8;

interface BlockingTimelineProps {
  tracks: Track[];
  playheadMs: number;
  selectedCueId: string | null;
  onSelectCue: (cueId: string | null) => void;
  /** committed on pointer-up after an edge drag: (cueId, edge, target ms, bypass snap, pin followers) */
  onCueResize: (
    cueId: string,
    edge: "left" | "right",
    ms: number,
    bypass: boolean,
    pin: boolean,
  ) => void;
  /** live range of the cue being dragged, for the Cues panel to mirror while dragging */
  onDragPreview?: (cueId: string, range: { startMs: number; durationMs: number } | null) => void;
  /** two-click creation: (subjectId, snapped startMs, snapped endMs) after the second click on the same track */
  onAddMovementCue?: (subjectId: string, startMs: number, endMs: number) => void;
  /** configurable modifiers (Settings > Shortcuts) */
  snapBypassModifier?: Modifier;
  pinModifier?: Modifier;
  /** pointer-down anywhere in the time area: seek the playhead to that timestamp */
  onSeek?: (ms: number) => void;
  /** wheel scroll on the canvas (horizontal or vertical) scrubs the playhead by this many ms */
  onScrub?: (deltaMs: number) => void;
  /** snap/ruler grid step in ms, adapted to the current zoom (resolution) */
  gridMs?: number;
  /** visible time window — only cues intersecting it are drawn (perf) */
  windowStartMs: number;
  windowEndMs: number;
  /** ref to the horizontal scroller, synced with the script strip */
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (scrollLeft: number, clientWidth: number) => void;
  /** playback controls overlay at the top-left of the gutter (#312) */
  playing?: boolean;
  onPlayPause?: () => void;
  onStop?: () => void;
  onPreviousLine?: () => void;
  onNextLine?: () => void;
  /** cog button opening the playback settings dialog (#312) */
  onOpenPlaybackSettings?: () => void;
  /** disabled in movement-cue edit mode (#249) */
  playbackDisabled?: boolean;
}

interface DragState {
  cueId: string;
  edge: "left" | "right";
  ms: number;
  bypass: boolean;
  pin: boolean;
  /** clientX at pointer-down: a click without movement must not resize */
  startClientX: number;
}

/**
 * Timeline (#249): one track per subject with its label in a left gutter —
 * lineAudio tracks first, then movement tracks, no group headers — with cues
 * as rectangles on a raw 2D canvas; line texts are drawn on the lineAudio
 * cues themselves (ellipsis-truncated). Click a cue to select it (inspector
 * panel); each editable cue has visible
 * handles at its left/right ends — drag one to resize (snapped to the grid
 * unless Shift is held). The canvas is
 * viewport-sized (never the whole timeline) and only the window around the
 * playhead is painted; the playhead stays centered.
 */
export function BlockingTimeline(props: BlockingTimelineProps) {
  const { t } = useTranslation("blocking");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // CSS-px size of the canvas viewport; the backing store is devicePixelRatio
  // scaled for sharpness, so hit-testing must use this, not canvas.width
  const viewSizeRef = useRef({ width: 800, height: 0 });
  const scrollRef = props.scrollRef;
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  // two-click movement-cue creation (#211): first click on a movement track's
  // background marks one end; the ghost follows the hover until the second click
  const [pendingAdd, setPendingAdd] = useState<{ trackId: string; ms: number } | null>(null);
  const pendingAddRef = useRef(pendingAdd);
  pendingAddRef.current = pendingAdd;
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  // horizontal scroll of the tracks area, to place the time overlay relative to the playhead
  const [scrollLeft, setScrollLeft] = useState(0);
  // raw text being edited in the time overlay input; null = show the live value
  const [timeEdit, setTimeEdit] = useState<string | null>(null);

  // order the tracks: Lines (lineAudio) first, then Movements — no group
  // header lines, rows sit directly below the ruler
  const groups: { kind: Track["kind"]; tracks: Track[] }[] = [
    { kind: "lineAudio", tracks: props.tracks.filter((tr) => tr.kind === "lineAudio") },
    { kind: "movement", tracks: props.tracks.filter((tr) => tr.kind === "movement") },
  ].filter((g) => g.tracks.length > 0);

  // row y-offset of each track within the canvas (directly below the ruler —
  // no group header lines)
  const trackRowY = (trackId: string): number => {
    let y = RULER_HEIGHT_PX;
    for (const group of groups) {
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
    // same mapping as the paint pass: the time area starts after the gutter
    const pxPerMs = (viewSizeRef.current.width - LABEL_GUTTER_PX) / (endMs - startMs);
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

  // movement track whose row contains (x, y), when no cue is hit there
  const movementTrackAt = (x: number, y: number): Track | null => {
    if (x < LABEL_GUTTER_PX) return null;
    for (const group of groups) {
      for (const track of group.tracks) {
        if (track.kind !== "movement") continue;
        const rowY = trackRowY(track.id);
        if (y >= rowY && y <= rowY + TRACK_HEIGHT_PX) return track;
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
    if (!canvasRef.current) return null;
    const startMs = props.windowStartMs;
    const endMs = Math.max(props.windowEndMs, startMs + 1);
    const pxPerMs = (viewSizeRef.current.width - LABEL_GUTTER_PX) / (endMs - startMs);
    return LABEL_GUTTER_PX + (props.playheadMs - startMs) * pxPerMs;
  };

  // true while dragging the red playhead line: moving seeks smoothly
  const playheadDragRef = useRef(false);

  // live range shown in the Cues panel while an edge is dragged (snapped like
  // the committed value, so the panel mirrors what pointer-up will commit)
  const emitDragPreview = (d: DragState) => {
    const cue = props.tracks.flatMap((t) => t.cues).find((c) => c.id === d.cueId);
    if (!cue || !props.onDragPreview) return;
    const snapped = snapMs(d.ms, props.gridMs ?? TIMELINE_GRID_MS, d.bypass);
    const range =
      d.edge === "right"
        ? { startMs: cue.startMs, durationMs: Math.max(MIN_CUE_MS, snapped - cue.startMs) }
        : {
            startMs: Math.min(snapped, cue.startMs + cue.durationMs - MIN_CUE_MS),
            durationMs:
              cue.startMs +
              cue.durationMs -
              Math.min(snapped, cue.startMs + cue.durationMs - MIN_CUE_MS),
          };
    props.onDragPreview(cue.id, range);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitTest(x, y);
    const onHandle = Boolean(hit?.edge && hit.cue.editable);
    const inRuler = y < RULER_HEIGHT_PX;
    // grabbing the red playhead line (not a resize handle) starts a playhead
    // drag: moving left/right changes the timestamp smoothly
    const phX = playheadCanvasX();
    const onPlayhead =
      !onHandle && phX !== null && x >= LABEL_GUTTER_PX && Math.abs(x - phX) <= PLAYHEAD_HIT_PX;
    // clicking the RULER seeks the playhead (#211); track backgrounds no longer
    // seek — they start/complete a two-click movement-cue creation instead
    if (x >= LABEL_GUTTER_PX && inRuler) {
      if (!onHandle) seekToClientX(e.clientX);
      canvas.setPointerCapture(e.pointerId);
      setPendingAdd(null);
    }
    if (onPlayhead) playheadDragRef.current = true;
    if (!hit) {
      props.onSelectCue(null);
      // click on a track background (not ruler, not gutter): two-click creation
      if (x >= LABEL_GUTTER_PX && !inRuler && props.onAddMovementCue) {
        const track = movementTrackAt(x, y);
        const snapped = snapMs(
          canvasMs(e.clientX),
          props.gridMs ?? TIMELINE_GRID_MS,
          modifierActive(e, props.snapBypassModifier ?? "shift"),
        );
        const pending = pendingAddRef.current;
        if (pending && track && track.id === pending.trackId) {
          // second click on the same track: create the cue spanning both ends
          const startMs = Math.min(pending.ms, snapped);
          const endMs = Math.max(pending.ms, snapped);
          setPendingAdd(null);
          if (endMs - startMs >= MIN_CUE_MS) {
            props.onAddMovementCue(track.subjectId, startMs, endMs);
          }
        } else if (track) {
          // first click: mark one end, ghost follows the hover
          setPendingAdd({ trackId: track.id, ms: snapped });
        } else {
          // click outside any movement track (e.g. a lineAudio track): cancel
          setPendingAdd(null);
        }
      } else if (pendingAddRef.current) {
        setPendingAdd(null);
      }
      return;
    }
    setPendingAdd(null);
    props.onSelectCue(hit.cue.id);
    if (hit.edge && hit.cue.editable) {
      const d = {
        cueId: hit.cue.id,
        edge: hit.edge,
        ms: canvasMs(e.clientX),
        bypass: modifierActive(e, props.snapBypassModifier ?? "shift"),
        pin: modifierActive(e, props.pinModifier ?? "ctrl"),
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
      const d = {
        ...pending,
        ms: canvasMs(e.clientX),
        bypass: modifierActive(e, props.snapBypassModifier ?? "shift"),
        pin: modifierActive(e, props.pinModifier ?? "ctrl"),
      };
      dragRef.current = d;
      setDrag(d);
      emitDragPreview(d);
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
    if (d && e.clientX !== d.startClientX) {
      props.onCueResize(d.cueId, d.edge, d.ms, d.bypass, d.pin);
    }
    props.onDragPreview?.(d?.cueId ?? "", null);
  };

  // ESC cancels a pending two-click cue creation (#211)
  useEffect(() => {
    if (!pendingAdd) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingAdd(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingAdd]);

  // wheel scroll on the canvas scrubs the playhead (#211): horizontal
  // (deltaX, e.g. trackpad two-finger swipe) and vertical (deltaY) both move
  // it in time; the dominant axis wins. Native non-passive listener so
  // preventDefault actually blocks the scroller's own scroll.
  const scrubRef = useRef(props.onScrub);
  scrubRef.current = props.onScrub;
  const windowRef = useRef({ startMs: props.windowStartMs, endMs: props.windowEndMs });
  windowRef.current = { startMs: props.windowStartMs, endMs: props.windowEndMs };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const onScrub = scrubRef.current;
      if (!onScrub) return;
      const d = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (d === 0) return;
      // deltaMode: 0 = px, 1 = lines, 2 = pages
      const px = e.deltaMode === 1 ? d * 16 : e.deltaMode === 2 ? d * canvas.clientHeight : d;
      const { startMs, endMs } = windowRef.current;
      const pxPerMs =
        (canvas.getBoundingClientRect().width - LABEL_GUTTER_PX) / Math.max(1, endMs - startMs);
      onScrub(px / pxPerMs);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scroller = scrollRef?.current;
    const viewWidth = scroller?.clientWidth ?? 800;
    const width = Math.min(Math.max(50, Math.floor(viewWidth)), MAX_CANVAS_WIDTH_PX);
    const height =
      RULER_HEIGHT_PX + groups.reduce((acc, g) => acc + g.tracks.length * TRACK_HEIGHT_PX, 0);
    // HiDPI sharpness: the backing store is scaled by devicePixelRatio while
    // the element keeps its CSS-px layout size; all painting stays in CSS px
    // through the transform, and hit-testing reads viewSizeRef (CSS px)
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    viewSizeRef.current = { width, height };
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // map the visible ms window onto the viewport-sized canvas (time area only)
    const startMs = props.windowStartMs;
    const endMs = Math.max(props.windowEndMs, startMs + 1);
    const pxPerMs = (width - LABEL_GUTTER_PX) / (endMs - startMs);
    const toX = (ms: number) => LABEL_GUTTER_PX + (ms - startMs) * pxPerMs;

    // clip everything to the time area (right of the gutter): cues that
    // start before the visible window must not overflow onto the names
    ctx.save();
    ctx.beginPath();
    ctx.rect(LABEL_GUTTER_PX, 0, width - LABEL_GUTTER_PX, height);
    ctx.clip();

    // ruler with grid marks at the TOP (time area only); the grid step
    // follows the zoom so marks stay readable, but text labels are always
    // whole seconds, whatever the resolution. Segments, second labels and
    // the gutter border all share the same color; marks are snapped to
    // half-pixels so they render as crisp 1px lines like the border
    ctx.strokeStyle = TIMELINE_HAIRLINE_COLOR;
    ctx.fillStyle = TIMELINE_HAIRLINE_COLOR;
    ctx.lineWidth = 1;
    ctx.font = "10px sans-serif";
    const gridStep = props.gridMs ?? TIMELINE_GRID_MS;
    // ruler hover indicator: a hairline at the hovered timestamp only — no
    // background band, so the ruler keeps its background and the second
    // labels stay fully visible while hovering (#211) — plus the timestamp
    // at the mouse position, live, next to the hairline
    if (hover && hover.y < RULER_HEIGHT_PX && hover.x >= LABEL_GUTTER_PX) {
      const hoverMs = msAtCanvasX(hover.x, width, LABEL_GUTTER_PX, startMs, endMs);
      const hx = Math.round(toX(hoverMs)) + 0.5;
      ctx.strokeStyle = TIMELINE_HAIRLINE_COLOR;
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(hx, RULER_HEIGHT_PX);
      ctx.stroke();
      const label = `${formatMsAsSeconds(hoverMs)}s`;
      const tw = ctx.measureText(label).width;
      // flip to the left of the hairline when the label would overflow the
      // right edge of the time area
      const tx = hx + 4 + tw <= width ? hx + 4 : hx - 4 - tw;
      ctx.fillStyle = TIMELINE_HAIRLINE_COLOR;
      ctx.fillText(label, tx, 10);
    }
    // labels always use the hairline color (a hover band must never leak a
    // translucent fillStyle into the second labels)
    ctx.fillStyle = TIMELINE_HAIRLINE_COLOR;
    const firstGrid = Math.ceil(startMs / gridStep) * gridStep;
    for (let ms = firstGrid; ms <= endMs; ms += gridStep) {
      const x = Math.round(toX(ms)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT_PX - 6);
      ctx.lineTo(x, RULER_HEIGHT_PX);
      ctx.stroke();
      if (ms % 1000 === 0 && ms >= 0) {
        ctx.fillText(`${ms / 1000}s`, x + 2, 10);
      }
    }

    // track rows + cues, directly below the ruler (no group header lines);
    // only cues inside the window are painted
    let y = RULER_HEIGHT_PX;
    ctx.font = "11px sans-serif";
    const current = currentLineColors();
    // current lineAudio cue (carried over inter-line gaps, #269)
    const currentCue = currentLineAudioCue(props.tracks, props.playheadMs);
    for (const group of groups) {
      for (const track of group.tracks) {
        // track row background, outlined with an ultra-thin light line
        ctx.fillStyle = "#FFF";
        ctx.fillRect(LABEL_GUTTER_PX, y, width - LABEL_GUTTER_PX, TRACK_HEIGHT_PX - 2);
        ctx.strokeStyle = TIMELINE_HAIRLINE_COLOR;
        ctx.lineWidth = 1;
        ctx.strokeRect(
          LABEL_GUTTER_PX + 0.5,
          y + 0.5,
          width - LABEL_GUTTER_PX - 1,
          TRACK_HEIGHT_PX - 3,
        );
        // cues
        for (const cue of track.cues) {
          if (cue.startMs >= endMs || cue.startMs + cue.durationMs <= startMs) continue;
          const x0 = toX(cue.startMs);
          const w = Math.max(2, cue.durationMs * pxPerMs);
          // the "current" lineAudio cue uses the same colors as the current
          // line in the Script viewer: accent fill at 13% + 1px accent border
          // (resolved from the live CSS tokens). During the inter-line gap the
          // last ended cue stays highlighted so playback reads seamlessly (#269)
          const isCurrent = cue.kind === "lineAudio" && cue.id === currentCue?.cue.id;
          ctx.fillStyle = isCurrent ? current.fill : track.color;
          ctx.fillRect(x0, y + 4, w, TRACK_HEIGHT_PX - 10);
          if (isCurrent) {
            ctx.strokeStyle = current.stroke;
            ctx.lineWidth = 1;
            ctx.strokeRect(x0 + 0.5, y + 4.5, w - 1, TRACK_HEIGHT_PX - 11);
          }
          // drag preview: the cue resized to the drag position; the handles
          // follow the previewed ends. The preview snaps to the grid like the
          // committed value (bypass only when the snap-bypass modifier is
          // held), so the dragged edge visually lands on the grid
          let effX0 = x0;
          let effW = w;
          if (drag && drag.cueId === cue.id) {
            const previewTrack =
              drag.edge === "right"
                ? resizeCueRight(track, cue.id, drag.ms, gridStep, drag.bypass)
                : resizeCueLeft(track, cue.id, drag.ms, gridStep, drag.bypass);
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

    // ghost of a pending two-click movement cue (#211): from the first click
    // to the current hover (or the click itself when not hovering)
    if (pendingAdd) {
      const track = props.tracks.find((t) => t.id === pendingAdd.trackId);
      if (track) {
        const rowY = trackRowY(track.id);
        const hoverMs =
          hover &&
          hover.y >= rowY &&
          hover.y <= rowY + TRACK_HEIGHT_PX &&
          hover.x >= LABEL_GUTTER_PX
            ? msAtCanvasX(hover.x, width, LABEL_GUTTER_PX, startMs, endMs)
            : pendingAdd.ms;
        const g0 = Math.min(pendingAdd.ms, hoverMs);
        const g1 = Math.max(pendingAdd.ms, hoverMs);
        ctx.fillStyle = "rgba(59, 130, 246, 0.30)";
        ctx.fillRect(toX(g0), rowY + 4, Math.max(2, (g1 - g0) * pxPerMs), TRACK_HEIGHT_PX - 10);
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          toX(g0) + 0.5,
          rowY + 4.5,
          Math.max(2, (g1 - g0) * pxPerMs) - 1,
          TRACK_HEIGHT_PX - 11,
        );
        // marker at the first click's end
        ctx.fillStyle = "#3b82f6";
        ctx.fillRect(toX(pendingAdd.ms) - 1, rowY + 2, 2, TRACK_HEIGHT_PX - 6);
      }
    }
    // playhead (stays centered: the window is centered on it), full height
    const playheadX = toX(props.playheadMs);
    ctx.strokeStyle = "#ef4444";
    ctx.beginPath();
    ctx.moveTo(playheadX, 0);
    ctx.lineTo(playheadX, height);
    ctx.stroke();

    ctx.restore();

    // gutter separator line only — no background fill; same color and
    // width as the ruler segments, second labels and track outlines
    ctx.strokeStyle = TIMELINE_HAIRLINE_COLOR;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LABEL_GUTTER_PX + 0.5, 0);
    ctx.lineTo(LABEL_GUTTER_PX + 0.5, height);
    ctx.stroke();

    // track names LAST, on top of everything (cues, playhead), in black,
    // with the cue-kind glyph in front of each name (#211), truncated with
    // an ellipsis to the remaining gutter width
    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#000000";
    for (const group of groups) {
      for (const track of group.tracks) {
        const rowY = trackRowY(track.id);
        paintCueKindIcon(ctx, track.kind, 4, rowY + TRACK_HEIGHT_PX / 2);
        let label = track.label;
        while (label.length > 1 && ctx.measureText(label + "…").width > LABEL_GUTTER_PX - 22) {
          label = label.slice(0, -1);
        }
        if (label !== track.label) label += "…";
        ctx.fillText(label, 18, rowY + 13);
      }
    }
  }, [
    props.tracks,
    props.playheadMs,
    props.windowStartMs,
    props.windowEndMs,
    props.gridMs,
    props.selectedCueId,
    drag,
    pendingAdd,
    hover,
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
    const y = e.clientY - rect.top;
    setHover({ x, y });
    const hit = hitTest(x, y);
    const phX = playheadCanvasX();
    const nearPlayhead =
      phX !== null && x >= LABEL_GUTTER_PX && Math.abs(x - phX) <= PLAYHEAD_HIT_PX;
    // ruler hover: the seek affordance (clicking the ruler moves the playhead)
    const inRuler = y < RULER_HEIGHT_PX && x >= LABEL_GUTTER_PX;
    canvas.style.cursor =
      hit?.edge || nearPlayhead
        ? "ew-resize"
        : hit
          ? "pointer"
          : inRuler
            ? "pointer"
            : pendingAddRef.current
              ? "crosshair"
              : "default";
  };

  // overlay positions, computed at render: the playhead's viewport x (canvas x
  // minus the horizontal scroll) drives the time input placement (#312) — the
  // input sits at the LEFT side of the playhead, its right border exactly on
  // the playhead line (64px wide input, box-sizing border-box)
  const timeOverlayWidthPx = 64;
  const startMs = props.windowStartMs;
  const endMs = Math.max(props.windowEndMs, startMs + 1);
  const pxPerMs = (viewSizeRef.current.width - LABEL_GUTTER_PX) / (endMs - startMs);
  const playheadViewportX = LABEL_GUTTER_PX + (props.playheadMs - startMs) * pxPerMs - scrollLeft;
  const timeOverlayLeft = Math.min(
    Math.max(LABEL_GUTTER_PX + 4, playheadViewportX - timeOverlayWidthPx),
    Math.max(LABEL_GUTTER_PX + 4, viewSizeRef.current.width - timeOverlayWidthPx - 4),
  );
  const secondsDisplay = formatMsAsSeconds(props.playheadMs);
  const commitTimeEdit = (raw: string) => {
    const v = parseFloat(raw);
    if (!Number.isNaN(v) && props.onSeek) {
      props.onSeek(Math.max(0, Math.round(v * 1000)));
    }
  };

  return (
    <div ref={containerRef} className={styles.container} aria-label={t("timeline.label")}>
      <div
        ref={props.scrollRef}
        className={styles.tracksScroll}
        onScroll={(e) => {
          setScrollLeft(e.currentTarget.scrollLeft);
          props.onScroll?.(e.currentTarget.scrollLeft, e.currentTarget.clientWidth);
        }}
      >
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onMouseMove={handleHoverCursor}
          onMouseLeave={() => setHover(null)}
        />
      </div>
      {props.onPlayPause ? (
        <div className={styles.playbackOverlay}>
          <Button
            icon="play"
            ariaLabel={props.playing ? t("controls.pause") : t("controls.play")}
            title={props.playing ? t("controls.pause") : t("controls.play")}
            active={props.playing}
            disabled={props.playbackDisabled}
            onClick={props.onPlayPause}
          />
          <Button
            icon="stop"
            ariaLabel={t("controls.stop")}
            title={t("controls.stop")}
            disabled={props.playbackDisabled}
            onClick={props.onStop}
          />
          <Button
            icon="skipBack"
            ariaLabel={t("controls.previousLine")}
            title={t("controls.previousLine")}
            disabled={props.playbackDisabled}
            onClick={props.onPreviousLine}
          />
          <Button
            icon="skipForward"
            ariaLabel={t("controls.nextLine")}
            title={t("controls.nextLine")}
            disabled={props.playbackDisabled}
            onClick={props.onNextLine}
          />
          {props.onOpenPlaybackSettings ? (
            <Button
              icon="settings"
              size="small"
              customClassNames={[styles.settingsButton]}
              ariaLabel={t("controls.playbackSettings")}
              title={t("controls.playbackSettings")}
              disabled={props.playbackDisabled}
              onClick={props.onOpenPlaybackSettings}
            />
          ) : null}
        </div>
      ) : null}
      {props.onSeek ? (
        <input
          className={styles.timeOverlay}
          style={{ left: timeOverlayLeft }}
          type="number"
          step="0.01"
          min={0}
          aria-label={t("controls.timestampInput")}
          title={`${t("controls.timestamp")} ${t("controls.timestampInput")}`}
          value={timeEdit ?? secondsDisplay}
          onFocus={() => setTimeEdit(secondsDisplay)}
          onChange={(e) => setTimeEdit(e.target.value)}
          onBlur={() => {
            if (timeEdit !== null) commitTimeEdit(timeEdit);
            setTimeEdit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitTimeEdit(timeEdit ?? secondsDisplay);
              setTimeEdit(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
      ) : null}
    </div>
  );
}

export default BlockingTimeline;
