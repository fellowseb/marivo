import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SHORTCUT_ACTIONS, eventMatchesBinding, type ShortcutAction } from "@marivo/utils";
import { useScriptContext } from "../script/script.context";
import { useShortcuts } from "../shortcuts/shortcuts.context";
import { isShortcutSuppressedTarget } from "../shortcuts/shortcut-event.utils";
import { safeSetItem } from "../../lib/safe-storage";
import { useMediaQuery } from "../../lib/use-media-query";
import {
  currentReadWordIndex,
  findLineContentForDisplay,
  handleDirections,
} from "../script/script.utils";
import { usePlayContext } from "../play-admin/play.context";
import Skeleton from "../../components/skeleton.component";
import DotLoader from "../../components/dot-loader.component";
import BlockingTimeline from "./blocking-timeline.component";
import BlockingStageControls from "./blocking-stage-controls.component";
import BlockingStage3d from "./blocking-stage-3d.component";
import BlockingStageEditor from "./blocking-stage-editor.component";
import BlockingStageViewer from "./blocking-stage-viewer.component";
import BlockingPlaybackSettingsDialog from "./blocking-playback-settings-dialog.component";
import BlockingStageDirectionsPanel from "./blocking-stage-directions-panel.component";

import StageLibraryDialog from "./blocking-stage-library-dialog.component";
import { FloorplanEditorDialog } from "./blocking-floorplan-editor-dialog.component";
import { buildStateWithLibraryPlan } from "./blocking-floorplan.lib";
import BlockingCuesPanel from "./blocking-cues-panel.component";
import {
  useOptionalStatusBar,
  useRegisterStatusBarSaveState,
} from "../../components/status-bar.context";
import { deriveBlockingMode, itemsMovableIn, selectionAllowedIn } from "./blocking-mode.lib";
import Script from "../script/script.component";
import { SidePanels } from "../../components/side-panels.component";
import { useBlockingPanels, useBlockingTabToolbar } from "./blocking-tab-toolbar.context";
import {
  addCharacter,
  addConfiguration,
  createConfiguration,
  createProp,
  PROP_DEFAULT_SIZE_MM,
  findElement,
  moveElementOrder,
  poseOf,
  removeConfiguration,
  removeCue,
  removeElement,
  setActiveConfiguration,
  setLineTiming,
  setOnStage,
  updateConfiguration,
  updateElement,
  updateTrack,
  type ScriptCharacter,
} from "./stage-state.lib";
import type { ElementConfiguration } from "./stage-plan.models";
import type { ConfigurationDialogValues } from "./blocking-configuration-dialog.component";
import { useStagePlan } from "./use-stage-plan";
import { useBlockingModifiers } from "./use-blocking-modifiers";
import {
  addMovementCue,
  addMovementCueRange,
  buildLineTracks,
  buildMovementTracks,
  clampLineRangeToTrack,
  currentLineAudioCue,
  gridMsForZoom,
  lastMovementEndedAtMs,
  lineCueStarts,
  lineStartMsByLineId,
  movementCoveringAtMs,
  moveCueEndpoint,
  movementPoseAtTime,
  MIN_CUE_MS,
  movementTrackId,
  nextLineStartMs,
  previousLineStartMs,
  resizeCueLeft,
  resizeCueRight,
  setCueRange,
  snapMs,
  timestampForLine,
  wordBoundaryMs,
  timelineDurationMs,
} from "./blocking-timeline.lib";
import { CUE_KIND_COLORS, type MovementCueData, type Track } from "./blocking.models";
import type { StagePlanState } from "./stage-plan.models";
import { DEFAULT_WPM, TIMELINE_PX_PER_MS, TIMELINE_ZOOM_LEVELS } from "./blocking.config";
import { logger } from "../../lib/logger";
import styles from "./blocking-tab.module.css";

/**
 * Blocking tab (wireframe v3, issue #215): top to bottom — script strip
 * (speaker name above, single full-width line, inline play/stop/jump),
 * multi-track canvas timeline, stage viewer canvas.
 */
const RESOLUTION_STORAGE_KEY = "marivo:blocking-resolution";
const WPM_STORAGE_KEY = "marivo:blocking-wpm";
const SPEED_STORAGE_KEY = "marivo:blocking-playback-speed";

/** Selectable playback speeds (playhead advance multiplier). */
export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;

/** Load a numeric setting from localStorage with a fallback. */
function loadNumber(key: string, fallback: number, allowed?: readonly number[]): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = Number(raw);
    if (!Number.isFinite(v)) return fallback;
    return allowed && !allowed.includes(v) ? fallback : v;
  } catch (error) {
    logger.warn(`failed to load ${key} from localStorage`, { error });
    return fallback;
  }
}

function saveNumber(key: string, v: number) {
  try {
    safeSetItem(key, String(v));
  } catch (error) {
    logger.warn(`failed to save ${key} to localStorage`, { error });
  }
}

/** Load the saved timeline resolution (px/ms); only known zoom levels are accepted. */
function loadPxPerMs(): number {
  try {
    const raw = localStorage.getItem(RESOLUTION_STORAGE_KEY);
    if (!raw) return TIMELINE_PX_PER_MS;
    const v = Number(raw);
    return (TIMELINE_ZOOM_LEVELS as readonly number[]).includes(v) ? v : TIMELINE_PX_PER_MS;
  } catch (error) {
    logger.warn("failed to load blocking resolution from localStorage", { error });
    return TIMELINE_PX_PER_MS;
  }
}

function BlockingTab() {
  const scriptContext = useScriptContext();
  const playContext = usePlayContext();
  const playUri = playContext?.dataOr(undefined)?.details.uri ?? "";
  const canWriteStage = Boolean(playContext?.dataOr(undefined)?.permissions?.blockingWrite);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  // viewport width of the timeline scroller, to derive the centered window
  const [tracksViewportPx, setTracksViewportPx] = useState(800);
  // timeline resolution (zoom) in px per ms, persisted to localStorage; the
  // snap grid adapts to it, so zooming in reaches the 10ms (1/100s) precision
  const [pxPerMs, setPxPerMsState] = useState(loadPxPerMs);
  const setPxPerMs = (v: number) => {
    setPxPerMsState(v);
    try {
      safeSetItem(RESOLUTION_STORAGE_KEY, String(v));
    } catch (error) {
      logger.warn("failed to save blocking resolution to localStorage", { error });
    }
  };
  // speech rate used to derive wpm line-cue durations (#211), persisted
  const [wpm, setWpmState] = useState(() => loadNumber(WPM_STORAGE_KEY, DEFAULT_WPM));
  const setWpm = (v: number) => {
    const clamped = Math.min(600, Math.max(20, Math.round(v)));
    setWpmState(clamped);
    saveNumber(WPM_STORAGE_KEY, clamped);
  };
  // playback speed multiplier (playhead advance), persisted (#211)
  const [playbackSpeed, setPlaybackSpeedState] = useState(() =>
    loadNumber(SPEED_STORAGE_KEY, 1, PLAYBACK_SPEEDS),
  );
  const setPlaybackSpeed = (v: number) => {
    setPlaybackSpeedState(v);
    saveNumber(SPEED_STORAGE_KEY, v);
  };
  const gridMs = useMemo(() => gridMsForZoom(pxPerMs), [pxPerMs]);
  const tracksScrollRef = useRef<HTMLDivElement>(null);

  const scriptCharacters = useMemo(
    () => Object.entries(scriptContext.characters).map(([id, label]) => ({ id, label })),
    [scriptContext.characters],
  );

  const stage = useStagePlan(playUri, scriptCharacters, canWriteStage);
  // stage floorplan library dialog (#307)
  const [libraryOpen, setLibraryOpen] = useState(false);
  // topology floorplan editor dialog (#330)
  const [floorplanEditOpen, setFloorplanEditOpen] = useState(false);
  // isometric 3D view (#330 phase 4) — view-only demo, no editing
  const [view3d, setView3d] = useState(false);
  /** camera yaw in the 3D view: 0 = front-right (default), 90 = front-left side */
  const [viewOrientation, setViewOrientation] = useState(0);
  // playback settings modal, opened from the timeline overlay cog (#312)
  const [playbackSettingsOpen, setPlaybackSettingsOpen] = useState(false);
  const applyLibraryPlan = useCallback(
    (plan: { id: number; state: StagePlanState }) => {
      if (!stage.state) return;
      const swap = buildStateWithLibraryPlan(stage.state, plan.state, plan.id);
      stage.commit(swap.state);
      setLibraryOpen(false);
    },
    [stage],
  );
  const modifiers = useBlockingModifiers();
  // live range of the cue currently dragged on the canvas (mirrored in the
  // Cues panel while dragging)
  const [dragPreview, setDragPreview] = useState<{
    cueId: string;
    startMs: number;
    durationMs: number;
  } | null>(null);

  const lines = useMemo(
    () =>
      scriptContext.linesOrder
        .map((id) => scriptContext.lines.get(id))
        .filter((line) => Boolean(line))
        .map((line) => {
          // orphan lines (no resolvable content) get empty text (#275)
          const content = findLineContentForDisplay(
            line,
            scriptContext.lineContents,
            scriptContext.lineToContents,
          );
          return {
            id: line.id,
            type: line.type,
            text: content?.text ?? "",
            characters:
              line.type === "chartext" && content && content.lineType === "chartext"
                ? content.characters
                : undefined,
            // content can be null for orphan lines — keep them as empty,
            // non-deleted lines instead of crashing (#275)
            deleted: content?.deleted ?? false,
          };
        })
        .filter((line) => !line.deleted),
    [
      scriptContext.linesOrder,
      scriptContext.lines,
      scriptContext.lineContents,
      scriptContext.lineToContents,
    ],
  );

  // tracks (#249): line tracks are derived from the script (one per speaking
  // character); movement tracks are persisted in the stage plan state (one
  // per on-stage element)
  const lineTracks = useMemo(
    () =>
      buildLineTracks(lines, scriptCharacters, {
        wpm,
        lineOverrides: stage.state?.lineTimings,
      }),
    [lines, scriptCharacters, wpm, stage.state?.lineTimings],
  );
  // stage elements currently on stage (characters + props): one movement
  // track each, and the addable targets of the Cues panel combobox
  const onStageElements = useMemo(
    () =>
      (stage.state?.elements ?? [])
        .filter((el) => el.onStage !== false)
        .map((el) => ({ id: el.id, label: el.label })),
    [stage.state?.elements],
  );
  const movementTracks = useMemo(
    () => buildMovementTracks(onStageElements, stage.state?.tracks as Track[] | undefined),
    [onStageElements, stage.state?.tracks],
  );
  const tracks = useMemo(() => [...lineTracks, ...movementTracks], [lineTracks, movementTracks]);
  // option A (#293): at the playhead, an element covered by a movement cue is
  // owned by that movement — it is NOT movable in stage-item-selected mode
  const blockedMoveIds = useMemo(() => {
    const set = new Set<string>();
    for (const el of onStageElements) {
      if (movementCoveringAtMs(movementTracks, el.id, playheadMs)) set.add(el.id);
    }
    return set;
  }, [onStageElements, movementTracks, playheadMs]);
  // the cue currently selected on the timeline (shown in the Cues panel)
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const selectedCue = tracks.flatMap((tr) => tr.cues).find((c) => c.id === selectedCueId);
  // mode state machine (#293): derived, never stored — playback > movement
  // cue selected > stage item selected > default
  const mode = deriveBlockingMode({
    playing,
    selectedCueKind: selectedCue?.kind ?? null,
    selectedItemId: stage.selectedId,
  });
  // report this page's save state to the status bar (#290)
  useRegisterStatusBarSaveState("blocking", {
    saving: stage.saving,
    saveError: stage.saveError,
    lastSavedAt: stage.lastSavedAt,
    unsaved: stage.unsaved,
  });
  // back to default mode: stop playback, clear both selections (#293)
  const resetToDefault = useCallback(() => {
    setPlaying(false);
    setSelectedCueId(null);
    stage.setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // show the current mode in the status bar, on the right next to the save
  // status; in a non-default mode append "(ESC to exit)" (#293)
  const { t } = useTranslation("blocking");
  // depend on the stable setter, NOT the context value: the value object
  // changes identity on every setModeItem call (fresh item object), which
  // would re-run this effect in an infinite update loop (#298)
  const setModeItem = useOptionalStatusBar()?.setModeItem;
  useEffect(() => {
    if (!setModeItem) return;
    setModeItem({
      icon: "command",
      label: t(`modes.${mode}`),
      hint: mode === "default" ? undefined : t("modes.escHint"),
    });
    return () => setModeItem(null);
  }, [setModeItem, mode, t]);
  // ESC anywhere goes back to default mode (#293)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isShortcutSuppressedTarget(e.target)) return;
      resetToDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resetToDefault]);
  // selection wrappers enforcing the mode rules (#293): no selection during
  // playback; selecting a stage item clears the cue (last selection wins);
  // selecting a cue while an item is selected switches to cue mode
  const handleSelectStageItem = (id: string | null) => {
    if (!selectionAllowedIn(mode)) return;
    stage.setSelectedId(id);
    if (id) setSelectedCueId(null);
  };
  const handleSelectCue = (id: string | null) => {
    if (!selectionAllowedIn(mode)) return;
    setSelectedCueId(id);
  };
  // live (uncommitted) position/orientation of the element being dragged or
  // transformed on the 2D view — shown in the stage directions Details panel
  const [livePatch, setLivePatch] = useState<{
    id: string;
    xMm?: number;
    yMm?: number;
    rotationDeg?: number;
  } | null>(null);
  // option C (#293): in the kept-pose region (after a movement ended, before
  // the next one), the rendered pose is that movement's `to` — moving the item
  // there must retarget the cue's `to`, not just the base pose (the base pose
  // only renders before the first movement)
  const handlePoseCommit = (id: string, next: StagePlanState) => {
    if (!stage.state) return;
    const before = findElement(stage.state, id);
    const after = findElement(next, id);
    if (
      before &&
      after &&
      (before.xMm !== after.xMm ||
        before.yMm !== after.yMm ||
        before.rotationDeg !== after.rotationDeg)
    ) {
      const track = movementTracks.find((t) => t.subjectId === id);
      const lastEnded = lastMovementEndedAtMs(movementTracks, id, playheadMs);
      if (track && lastEnded) {
        next = updateTrack(
          next,
          moveCueEndpoint(track, lastEnded.id, "to", {
            xMm: after.xMm,
            yMm: after.yMm,
            rotationDeg: after.rotationDeg,
          }),
        );
      }
    }
    stage.commit(next);
    setLivePatch(null);
  };
  const handleCommit = (next: StagePlanState) => {
    stage.commit(next);
    setLivePatch(null);
  };
  const totalMs = timelineDurationMs(tracks);

  // the drawn window is exactly centered on the playhead (red line stays in
  // the middle). Derived synchronously (useMemo, not an effect) so the canvas
  // never paints an off-center playhead for one frame — that intermediate
  // paint was the "red line jumps a few pixels" on every tick/drag move.
  const viewWindow = useMemo(() => {
    const visibleMs = tracksViewportPx / pxPerMs;
    const half = visibleMs / 2;
    // never clamped: the playhead is always drawn at the exact center,
    // leaving empty canvas on the left at the start / right at the end
    return { startMs: playheadMs - half, endMs: playheadMs + half };
  }, [playheadMs, tracksViewportPx, pxPerMs]);

  // track the timeline scroller's width
  useEffect(() => {
    const el = tracksScrollRef.current;
    if (!el) return;
    const measure = () => setTracksViewportPx(el.clientWidth || 800);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // the strip has a 50% left padding, so scrollLeft = playheadX centers it
  // (the tracks canvas is viewport-sized and never scrolls; scrollbars hidden)
  useEffect(() => {
    const targetLeft = playheadMs * pxPerMs;
    if (tracksScrollRef.current) tracksScrollRef.current.scrollLeft = targetLeft;
  }, [playheadMs, totalMs, tracks.length, pxPerMs]);

  // current line = the lineAudio cue containing the playhead
  // current lineAudio cue: containing the playhead, or carried over the
  // inter-line gap (#269) so the current line doesn't flicker off mid-playback
  const current = useMemo(() => currentLineAudioCue(tracks, playheadMs), [tracks, playheadMs]);
  const currentCue = current?.cue;
  const currentLineId = currentCue?.data?.lineId as string | undefined;
  // reading progress of the current line (#269), shown playing or paused;
  // 1 during the inter-line gap (the line is fully read by then)
  const readProgress = current?.progress ?? null;
  const currentLineText = useMemo(
    () => lines.find((l) => l.id === currentLineId)?.text ?? "",
    [lines, currentLineId],
  );

  // line audio cues with their text, for word-by-word keyboard seeking (#69)
  const wordNavCues = useMemo(
    () =>
      tracks
        .filter((t) => t.kind === "lineAudio")
        .flatMap((t) => t.cues)
        .map((c) => {
          const line = lines.find((l) => l.id === c.data?.lineId);
          // same text the read-only ScriptLine highlights: handleDirections
          // strips the leading ((...)) prefix for cue lines (#69) — using
          // the raw text here made word counts differ from the highlight
          const text =
            line && line.type === "chartext" ? handleDirections(line.text)[1] : (line?.text ?? "");
          return { startMs: c.startMs, durationMs: c.durationMs, text };
        }),
    [tracks, lines],
  );
  // vertical center (content-space) of the current row: the current word's
  // row while a word is being read, else the first text row of the cue line
  const [markerTop, setMarkerTop] = useState<number | null>(null);
  const measureCurrentRowCenter = (): number | null => {
    const scroller = scriptColumnRef.current;
    if (!scroller || !currentLineId || typeof document.createRange !== "function") return null;
    const el = scroller.querySelector<HTMLElement>(`#script-line-${CSS.escape(currentLineId)}`);
    if (!el) return null;
    // the marker follows the current word's row whenever a read position is
    // known — playing OR paused (#269); only when no progress exists (stop,
    // before the first line) does it sit on the first row of the cue line
    const wordIndex =
      readProgress != null ? currentReadWordIndex(currentLineText, readProgress) : null;
    const span = wordIndex != null ? el.querySelector('span[class*="wordRead"]') : null;
    const range = document.createRange();
    if (span) {
      range.selectNodeContents(span);
    } else {
      // first TEXT node of the cue line's text = first visual row, even when
      // the first word is wrapped in the highlight span
      const textEl = el.querySelector<HTMLElement>('[class*="repliqueText"]') ?? el;
      const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
      const firstText = walker.nextNode();
      if (firstText) {
        range.setStart(firstText, 0);
        range.setEnd(firstText, 1);
      } else {
        range.selectNodeContents(textEl);
      }
    }
    if (typeof range.getBoundingClientRect !== "function") return null;
    const r = range.getBoundingClientRect();
    if (r.height <= 0) return null;
    return r.top - scroller.getBoundingClientRect().top + scroller.scrollTop + r.height / 2;
  };
  useEffect(() => {
    setMarkerTop(measureCurrentRowCenter());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLineId, readProgress, lines, playing]);
  // stage characters whose script character is speaking on the current line
  // (yellow border in the 2D view, #249)
  const speakingElementIds = useMemo(() => {
    const line = lines.find((l) => l.id === currentLineId);
    const speakerIds = new Set(line?.characters ?? []);
    return new Set(
      (stage.state?.elements ?? [])
        .filter((el) => el.refId !== undefined && speakerIds.has(el.refId))
        .map((el) => el.id),
    );
  }, [lines, currentLineId, stage.state?.elements]);
  // start timestamp of each speaking line's audio cue, for line->time mapping
  const cueStartByLineId = useMemo(() => lineStartMsByLineId(lineTracks), [lineTracks]);
  // seek the playhead to a script line: its own cue start when speaking, the
  // next speaking line's start otherwise (#251)
  const handleSeekLine = (lineId: string) => {
    const ts = timestampForLine(lineId, scriptContext.linesOrder, cueStartByLineId);
    if (ts !== undefined) handleSeek(ts);
  };
  // shared Script column (#251 spike): scroll <-> timestamp sync. The
  // read-line marker sits at 1/3 of the column height.
  const scriptColumnRef = useRef<HTMLDivElement>(null);
  // scrollTop of the last programmatic scroll: the scroll event it triggers
  // must NOT feed back into a seek (that would restart the line on resume)
  const lastProgrammaticScrollRef = useRef<number | null>(null);
  const scriptScrollSeekLineRef = useRef<string | null>(null);
  const scriptScrollRafRef = useRef<number | null>(null);
  // content-space top of the visual row last followed (#269): the scroll
  // follows the current word's literal line (a replique wraps over many rows)
  const lastFollowedRowRef = useRef<number | null>(null);
  const READ_LINE_FRACTION = 1 / 3;
  // programmatic scroll (playhead -> script): put the line's top edge on the
  // read line; when a word index is given (playback, #269), align the top of
  // the word currently being read instead
  const scrollScriptToLine = (lineId: string, wordIndex?: number | null) => {
    const scroller = scriptColumnRef.current;
    const el = scroller?.querySelector<HTMLElement>(`#script-line-${CSS.escape(lineId)}`);
    if (!scroller || !el) return;
    const scrollerRect = scroller.getBoundingClientRect();
    let targetTop: number | null = null;
    if (wordIndex != null) {
      // only the current word is wrapped in a span, and it is
      // display:contents (no box), so measure it with a Range over its
      // contents
      const span = el.querySelector('span[class*="wordRead"]');
      if (span) {
        const range = document.createRange();
        range.selectNodeContents(span);
        // jsdom Range has no layout: getBoundingClientRect may be missing
        const rect =
          typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
        // align the marker with the vertical CENTER of the current word's row
        if (rect && rect.height > 0) targetTop = rect.top + rect.height / 2;
      }
    }
    if (targetTop === null) {
      // align on the first row of the cue line's TEXT (not the character row),
      // vertically centered on that row. Measure the first TEXT node's first
      // character via a TreeWalker: selectNodeContents + setEnd(el, 1) would
      // select the first child NODE (a whole multi-row text node on long
      // lines), whose rect center lands in the middle of the cue line.
      const textEl = el.querySelector<HTMLElement>('[class*="repliqueText"]') ?? el;
      const range = document.createRange();
      const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
      const firstText = walker.nextNode();
      if (firstText) {
        range.setStart(firstText, 0);
        range.setEnd(firstText, Math.min(1, firstText.textContent?.length ?? 1));
      } else {
        range.selectNodeContents(textEl);
      }
      const rowRect =
        typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : null;
      if (rowRect && rowRect.height > 0) {
        targetTop = rowRect.top + rowRect.height / 2;
      } else {
        targetTop = textEl.getBoundingClientRect().top;
      }
    }
    scroller.scrollTop += targetTop - scrollerRect.top - scroller.clientHeight * READ_LINE_FRACTION;
    lastProgrammaticScrollRef.current = scroller.scrollTop;
  };
  // playhead moved (playback, drag, timeline, navigate, click): scroll the
  // script so the current line's top sits on the read line
  useEffect(() => {
    if (!currentLineId) return;
    const skip = scriptScrollSeekLineRef.current === currentLineId;
    scriptScrollSeekLineRef.current = null;
    if (!skip) {
      lastFollowedRowRef.current = null; // new replique: always follow
      scrollScriptToLine(currentLineId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLineId]);
  // follow the literal visual line (row) the current word is on (#269): pin
  // the word's row to the read line, but only when the word moved to another
  // row — no per-frame yanking within the same row
  useEffect(() => {
    if (!currentLineId || readProgress == null) return;
    const wordIndex = currentReadWordIndex(currentLineText, readProgress);
    let rowTop: number | null = null;
    if (wordIndex != null) {
      const scroller = scriptColumnRef.current;
      const el = scroller?.querySelector<HTMLElement>(`#script-line-${CSS.escape(currentLineId)}`);
      const span = el?.querySelector('span[class*="wordRead"]');
      if (span && scroller && typeof document.createRange === "function") {
        const range = document.createRange();
        range.selectNodeContents(span);
        if (typeof range.getBoundingClientRect === "function") {
          const r = range.getBoundingClientRect();
          if (r.height > 0) {
            rowTop = r.top - scroller.getBoundingClientRect().top + scroller.scrollTop; // content-space top
          }
        }
      }
    }
    if (rowTop === null) {
      lastFollowedRowRef.current = null;
    } else if (
      lastFollowedRowRef.current !== null &&
      Math.abs(rowTop - lastFollowedRowRef.current) < 8 // same visual row
    ) {
      return;
    }
    scrollScriptToLine(currentLineId, wordIndex);
    if (rowTop !== null) lastFollowedRowRef.current = rowTop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentLineId, readProgress]);
  // user scroll: the line closest to the read line seeks the playhead
  const handleScriptColumnScroll = () => {
    if (scriptScrollRafRef.current !== null) return;
    scriptScrollRafRef.current = requestAnimationFrame(() => {
      scriptScrollRafRef.current = null;
      const scroller = scriptColumnRef.current;
      if (!scroller) return;
      // ignore the scroll event caused by our own programmatic scroll
      if (scroller.scrollTop === lastProgrammaticScrollRef.current) return;
      const readY =
        scroller.getBoundingClientRect().top + scroller.clientHeight * READ_LINE_FRACTION;
      let best: string | null = null;
      let bestDist = Infinity;
      for (const el of Array.from(scroller.querySelectorAll<HTMLElement>('[id^="script-line-"]'))) {
        const dist = Math.abs(el.getBoundingClientRect().top - readY);
        if (dist < bestDist) {
          bestDist = dist;
          best = el.id.slice("script-line-".length);
        }
      }
      if (best && best !== scriptScrollSeekLineRef.current) {
        scriptScrollSeekLineRef.current = best;
        handleSeekLine(best);
      }
    });
  };

  // playback clock: advance the playhead in real time while playing.
  // requestAnimationFrame (not setInterval): at 60fps the timeline content
  // scrolls smoothly under the fixed red line instead of jumping ~2.5px
  // every 50ms tick
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    // use the rAF timestamp (frame clock), so fake timers can drive it in tests
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last === null ? 0 : now - last;
      last = now;
      // playback speed multiplies the playhead advance (#211); playback-only,
      // never affects stored cue times
      setPlayheadMs((prev) => Math.min(prev + dt * playbackSpeed, totalMs));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, totalMs, playbackSpeed]);

  // stop at the end of the timeline
  useEffect(() => {
    if (totalMs > 0 && playheadMs >= totalMs) setPlaying(false);
  }, [playheadMs, totalMs]);

  const handlePlayPause = () => {
    if (!playing && playheadMs >= totalMs) setPlayheadMs(0);
    // starting playback: make sure the script view shows the current word
    // (not the start of the line — the user may have seeked mid-line)
    if (!playing && currentLineId) {
      scriptScrollSeekLineRef.current = null;
      scrollScriptToLine(
        currentLineId,
        readProgress != null ? currentReadWordIndex(currentLineText, readProgress) : null,
      );
    }
    // play → playback mode (selections locked); pause → default mode (#293)
    setSelectedCueId(null);
    stage.setSelectedId(null);
    setPlaying((prev) => !prev);
  };
  const handleStop = () => {
    // stop → default mode, playhead back to 0 (#293)
    setPlaying(false);
    setPlayheadMs(0);
    setSelectedCueId(null);
    stage.setSelectedId(null);
  };
  // Previous/Next line (#269): prev = current line's start, unless already at
  // a line start -> the one before; next = first line start after the playhead.
  // The target line's first row (and so the marker) is scrolled into view.
  const lineStarts = useMemo(() => lineCueStarts(tracks), [tracks]);
  const jumpToLineStart = (target: number | undefined) => {
    if (target === undefined) return;
    setPlayheadMs(target);
    setSelectedCueId(null);
    const lineId = tracks
      .filter((t) => t.kind === "lineAudio")
      .flatMap((t) => t.cues)
      .find((c) => c.startMs === target)?.data?.lineId as string | undefined;
    if (lineId) {
      lastFollowedRowRef.current = null;
      scrollScriptToLine(lineId, null);
    }
  };
  const handlePreviousLine = () => jumpToLineStart(previousLineStartMs(lineStarts, playheadMs));
  const handleNextLine = () => jumpToLineStart(nextLineStartMs(lineStarts, playheadMs));
  // click on the timeline (anywhere in the time area, cue included): move the
  // playhead there and leave movement-cue edit mode, like STOP/JUMP do.
  // Rounded: cue timestamps must stay integers (API safeint schema)
  const handleSeek = (ms: number) => {
    setPlayheadMs(Math.round(ms));
    setSelectedCueId(null);
  };
  // wheel scroll on the timeline canvas scrubs the playhead (#211); like a
  // click-seek, it stops playback
  const handleScrub = useCallback(
    (deltaMs: number) => {
      setPlaying(false);
      handleSeek(Math.min(Math.max(playheadMs + deltaMs, 0), totalMs));
    },
    [playheadMs, totalMs],
  );
  // keyboard shortcuts (#69): play/pause, stop, previous/next line and
  // word-by-word seeking. Bindings are editable per user in personal settings.
  const { shortcuts } = useShortcuts();
  // latest dispatch closures, so the window listener only re-binds when the
  // bindings themselves change
  const shortcutDispatchRef = useRef<Record<ShortcutAction, () => void> | null>(null);
  // when a stage element is selected, the arrow keys belong to the 2D editor
  // (move the element) — word/line navigation must not also fire (#69)
  const stageSelectedRef = useRef(stage.selectedId);
  useEffect(() => {
    stageSelectedRef.current = stage.selectedId;
  });
  useEffect(() => {
    const seekWord = (direction: "previous" | "next") => {
      const target = wordBoundaryMs(wordNavCues, playheadMs, direction);
      if (target === null) return;
      handleSeek(target);
    };
    shortcutDispatchRef.current = {
      playPause: handlePlayPause,
      stop: handleStop,
      previousLine: handlePreviousLine,
      nextLine: handleNextLine,
      previousWord: () => seekWord("previous"),
      nextWord: () => seekWord("next"),
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isShortcutSuppressedTarget(event.target)) return;
      const action = SHORTCUT_ACTIONS.find((a) => eventMatchesBinding(event, shortcuts[a]));
      if (!action) return;
      if (
        stageSelectedRef.current &&
        (action === "previousWord" ||
          action === "nextWord" ||
          action === "previousLine" ||
          action === "nextLine")
      ) {
        return; // let the stage editor handle the arrows
      }
      event.preventDefault();
      shortcutDispatchRef.current?.[action]();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts]);
  // --- cue editing (#249) ---
  const findCueTrack = (cueId: string): Track | undefined =>
    tracks.find((track) => track.cues.some((c) => c.id === cueId));

  // lineAudio cues are derived, not stored in state.tracks: their edits write
  // a lineTimings override (#211) keyed by the script line id, clamped so two
  // cues on the same track never collide
  const commitLineTiming = (
    cue: (typeof tracks)[number]["cues"][number],
    range: { startMs: number; durationMs: number },
    pin: boolean,
  ) => {
    if (!stage.state) return;
    const lineId = cue.data?.lineId as string | undefined;
    if (!lineId) return;
    const track = findCueTrack(cue.id);
    const clamped = track
      ? clampLineRangeToTrack(track, cue.id, range.startMs, range.durationMs)
      : range;
    let next = setLineTiming(stage.state, lineId, {
      timingSource: "manual",
      startMs: clamped.startMs,
      durationMs: clamped.durationMs,
    });
    // gap preservation (#211): unless the user pinned (Ctrl / checkbox), later
    // manual cues on the same track drop their stored startMs and follow the
    // layout cursor again, so the inter-line gap stays constant instead of
    // growing when this cue shrinks
    if (!pin && track) {
      const followers = track.cues.filter(
        (c) => c.id !== cue.id && c.startMs > clamped.startMs && c.kind === "lineAudio",
      );
      for (const f of followers) {
        const fid = f.data?.lineId as string | undefined;
        const existing = next.lineTimings?.[fid ?? ""];
        if (fid && existing?.timingSource === "manual" && existing.startMs !== undefined) {
          next = setLineTiming(next, fid, {
            timingSource: "manual",
            durationMs: existing.durationMs,
          });
        }
      }
    }
    stage.commit(next);
  };

  // edge-drag on the timeline: resize the cue (pushing overlapping cues right)
  const handleCueResize = (
    cueId: string,
    edge: "left" | "right",
    ms: number,
    bypass: boolean,
    pin: boolean,
  ) => {
    if (playing) return; // no cue edits during playback (#293)
    if (!stage.state) return;
    const track = findCueTrack(cueId);
    if (!track) return;
    const cue = track.cues.find((c) => c.id === cueId);
    if (!cue) return;
    if (track.kind === "lineAudio") {
      // any edit flips the cue to manual timing (#211); pin keeps followers in place
      const snapped = snapMs(ms, gridMs, bypass);
      if (edge === "right") {
        commitLineTiming(
          cue,
          {
            startMs: cue.startMs,
            durationMs: Math.max(snapped - cue.startMs, MIN_CUE_MS),
          },
          pin,
        );
      } else {
        const start = Math.min(snapped, cue.startMs + cue.durationMs - MIN_CUE_MS);
        commitLineTiming(
          cue,
          { startMs: start, durationMs: cue.startMs + cue.durationMs - start },
          pin,
        );
      }
      return;
    }
    if (track.kind !== "movement") return;
    const next =
      edge === "right"
        ? resizeCueRight(track, cueId, ms, gridMs, bypass)
        : resizeCueLeft(track, cueId, ms, gridMs, bypass);
    // no-op resize (handle clicked without moving): same reference, don't
    // commit — keeps the undo stack clean
    if (next === track) return;
    stage.commit(updateTrack(stage.state, next));
  };

  // Add button in the Cues panel: new movement cue at the playhead for the
  // selected stage element. The "from" pose is the element's pose AT the
  // playhead (interpolated when inside another movement), and the cue ends at
  // the character's current audio-line end when there is one, otherwise at
  // min(next movement of this element, playhead + 10s).
  const handleAddMovement = (elementId: string) => {
    if (playing) return; // no cue creation during playback (#293)
    if (!stage.state) return;
    const el = findElement(stage.state, elementId);
    if (!el) return;
    const from = poseByElement.get(elementId) ?? poseOf(el);
    // audio-line end for characters (the line cue of this character at the playhead)
    const untilMs = (() => {
      if (!el.refId) return undefined;
      const lineTrack = lineTracks.find((tr) => tr.subjectId === el.refId);
      const lineCue = lineTrack?.cues.find(
        (c) => playheadMs >= c.startMs && playheadMs < c.startMs + c.durationMs,
      );
      return lineCue ? lineCue.startMs + lineCue.durationMs : undefined;
    })();
    const existing = movementTracks.find((tr) => tr.subjectId === elementId);
    const track: Track = existing ?? {
      id: movementTrackId(elementId),
      kind: "movement",
      subjectId: elementId,
      label: el.label,
      color: CUE_KIND_COLORS.movement,
      cues: [],
    };
    // playhead can be fractional mid-playback; addMovementCue rounds to int.
    // characters face their trajectory by default (arrow forward is +y at
    // rotation 0, accounted for in the lib)
    const { track: next, cue } = addMovementCue(track, Math.round(playheadMs), from, {
      untilMs,
      faceTrajectory: el.kind === "character",
    });
    stage.commit(updateTrack(stage.state, next));
    setSelectedCueId(cue.id);
  };

  // two-click creation on a movement track background (#211): create a
  // movement cue spanning exactly [startMs, endMs] (already grid-snapped by
  // the canvas), from the element's pose at startMs
  const handleAddMovementCueRange = (elementId: string, startMs: number, endMs: number) => {
    if (playing) return; // no cue creation during playback (#293)
    if (!stage.state) return;
    const el = findElement(stage.state, elementId);
    if (!el) return;
    const from = poseByElement.get(elementId) ?? poseOf(el);
    const existing = movementTracks.find((tr) => tr.subjectId === elementId);
    const track: Track = existing ?? {
      id: movementTrackId(elementId),
      kind: "movement",
      subjectId: elementId,
      label: el.label,
      color: CUE_KIND_COLORS.movement,
      cues: [],
    };
    const { track: next, cue } = addMovementCueRange(track, startMs, endMs, from, {
      faceTrajectory: el.kind === "character",
    });
    stage.commit(updateTrack(stage.state, next));
    setSelectedCueId(cue.id);
  };

  // from/to edits in the Cues panel inspector
  const [pinFollowers, setPinFollowers] = useState(false);
  const handleCueRangeChange = (
    cueId: string,
    range: { startMs?: number; endMs?: number },
    pin: boolean = pinFollowers,
  ) => {
    if (playing) return; // no cue edits during playback (#293)
    if (!stage.state) return;
    const track = findCueTrack(cueId);
    if (!track) return;
    const cue = track.cues.find((c) => c.id === cueId);
    if (!cue) return;
    if (track.kind === "lineAudio") {
      const startMs = range.startMs !== undefined ? range.startMs : cue.startMs;
      const endMs = range.endMs !== undefined ? range.endMs : cue.startMs + cue.durationMs;
      commitLineTiming(
        cue,
        {
          startMs,
          durationMs: Math.max(endMs - startMs, MIN_CUE_MS),
        },
        pin,
      );
      return;
    }
    if (track.kind !== "movement") return;
    stage.commit(updateTrack(stage.state, setCueRange(track, cueId, range)));
  };

  // restore a manual line cue to its computed wpm length (#211): back to
  // timingSource "wpm" with no stored start/duration, so it recomputes
  const handleRestoreTiming = (cueId: string) => {
    if (!stage.state) return;
    const track = findCueTrack(cueId);
    const cue = track?.cues.find((c) => c.id === cueId);
    if (!track || track.kind !== "lineAudio" || !cue) return;
    const lineId = cue.data?.lineId as string | undefined;
    if (!lineId) return;
    stage.commit(setLineTiming(stage.state, lineId, { timingSource: "wpm" }));
  };

  // delete the selected cue (#249)
  const handleDeleteCue = (cueId: string) => {
    if (playing) return; // no cue deletion during playback (#293)
    if (!stage.state) return;
    stage.commit(removeCue(stage.state, cueId));
    setSelectedCueId(null);
  };

  // dragging a from/to ghost in movement-cue edit mode updates the cue (#249)
  const handleGhostMove = (which: "from" | "to", pose: MovementCueData["from"]) => {
    if (!stage.state || !selectedCueId) return;
    const track = findCueTrack(selectedCueId);
    if (!track || track.kind !== "movement") return;
    let next = updateTrack(stage.state, moveCueEndpoint(track, selectedCueId, which, pose));
    // chained with the NON-MOVING section before the first cue (#249): that
    // section renders the element's base pose, so editing the first cue's
    // "from" also moves the element's base position
    const first = [...track.cues].sort((a, b) => a.startMs - b.startMs)[0];
    if (first && first.id === selectedCueId && which === "from" && focusMovementCue) {
      next = updateElement(next, focusMovementCue.elementId, pose);
    }
    stage.commit(next);
  };

  // the selected movement cue drives the stage ghosts/dimming/trajectory (#249)
  const focusMovementCue =
    selectedCue?.kind === "movement" && selectedCue.data
      ? (selectedCue.data as unknown as MovementCueData)
      : null;

  // resolved pose per on-stage element at the playhead (#249): interpolated
  // inside a movement cue, KEPT at the cue's end pose after it ends, until
  // the element's next movement cue or the end of the timeline
  const poseByElement = useMemo(() => {
    const map = new Map<string, MovementCueData["from"]>();
    for (const el of stage.state?.elements ?? []) {
      if (el.onStage === false) continue;
      const pose = movementPoseAtTime(movementTracks, el.id, playheadMs, {
        faceTrajectory: el.kind === "character",
      });
      if (pose) map.set(el.id, pose);
    }
    return map;
  }, [movementTracks, playheadMs, stage.state?.elements]);

  // global undo/redo for the stage plan, exposed to the page toolbar
  const { setUndoRedo, setShowStageDirectionsPanel, setShowCuesPanel, dockMode, timelinePosition } =
    useBlockingTabToolbar();
  const panels = useBlockingPanels();
  // issue 325: on phones the panels render as an accordion bottom sheet (one
  // expanded panel at a time, headers as the chooser, persisted active panel)
  const isNarrow = useMediaQuery("(max-width: 900px)");
  useEffect(() => {
    setUndoRedo({
      undo: stage.undo,
      redo: stage.redo,
      canUndo: stage.canUndo,
      canRedo: stage.canRedo,
    });
  }, [setUndoRedo, stage.undo, stage.redo, stage.canUndo, stage.canRedo]);

  const handleAddCharacter = (c: ScriptCharacter, config?: ElementConfiguration) => {
    if (stage.state) stage.commit(addCharacter(stage.state, c, config));
  };
  // prop placement draft (#330): the create dialog arms a ghost on the 2D
  // canvas; the click on the plan commits the prop at the snapped point
  const [pendingProp, setPendingProp] = useState<{
    label: string;
    config?: ElementConfiguration;
  } | null>(null);

  const handleCreateProp = (label: string, config?: ElementConfiguration) => {
    if (!stage.state) return;
    setPendingProp({ label, config });
  };

  const handlePlaceProp = (xMm: number, yMm: number) => {
    if (!stage.state || !pendingProp) return;
    const before = new Set(stage.state.elements.map((el) => el.id));
    const next = createProp(stage.state, pendingProp.label, stage.gridMm, pendingProp.config, {
      xMm,
      yMm,
    });
    stage.commit(next);
    // select the new prop in the 2D view and the panels
    const added = next.elements.find((el) => !before.has(el.id));
    if (added) stage.setSelectedId(added.id);
    setPendingProp(null);
  };

  // Escape cancels an armed placement draft even when the canvas has no focus
  useEffect(() => {
    if (!pendingProp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingProp(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingProp]);
  const handleUpdateConfiguration = (
    elementId: string,
    configurationId: string,
    values: ConfigurationDialogValues,
  ) => {
    if (stage.state)
      stage.commit(updateConfiguration(stage.state, elementId, configurationId, values));
  };
  const handleAddConfiguration = (elementId: string, values: ConfigurationDialogValues) => {
    if (stage.state)
      stage.commit(addConfiguration(stage.state, elementId, createConfiguration(values)));
  };
  const handleRemoveConfiguration = (elementId: string, configurationId: string) => {
    if (stage.state) stage.commit(removeConfiguration(stage.state, elementId, configurationId));
  };
  const handleMoveElement = (elementId: string, direction: -1 | 1) => {
    if (stage.state) stage.commit(moveElementOrder(stage.state, elementId, direction));
  };
  const handleSetOnStage = (elementId: string, onStage: boolean) => {
    if (stage.state) stage.commit(setOnStage(stage.state, elementId, onStage));
  };
  const handleDeleteSelected = () => {
    if (stage.state && stage.selectedId) {
      stage.commit(removeElement(stage.state, stage.selectedId));
      stage.setSelectedId(null);
    }
  };
  const handleSwitchConfiguration = (elementId: string, configurationId: string) => {
    if (stage.state) stage.commit(setActiveConfiguration(stage.state, elementId, configurationId));
  };

  return (
    <div
      className={[
        styles.container,
        dockMode === "left" ? styles.dockLeft : "",
        dockMode === "float" ? styles.dockFloat : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.main}>
        <div className={styles.stageSection}>
          <div className={styles.stageRow}>
            <div className={styles.scriptColumnWrap}>
              <div
                className={styles.scriptPageColumn}
                ref={scriptColumnRef}
                onScroll={handleScriptColumnScroll}
              >
                <Script
                  scriptContext={scriptContext}
                  isEditable={false}
                  currentLineId={currentLineId ?? null}
                  readProgress={readProgress}
                  onLineSeek={handleSeekLine}
                />
                {markerTop != null && (
                  <div className={styles.scriptReadLine} style={{ top: markerTop }} aria-hidden />
                )}
              </div>
            </div>
            <div className={styles.stageCanvas}>
              {stage.selectedId && blockedMoveIds.has(stage.selectedId) ? (
                <div className={styles.movementHint}>{t("stage.insideMovementHint")}</div>
              ) : null}
              {stage.state && view3d ? (
                <BlockingStage3d
                  state={stage.state}
                  label={t("stage.label")}
                  poseByElement={poseByElement}
                  orientationDeg={viewOrientation}
                />
              ) : stage.state ? (
                canWriteStage ? (
                  <BlockingStageEditor
                    state={stage.state}
                    selectedId={stage.selectedId}
                    onSelect={handleSelectStageItem}
                    itemsMovable={itemsMovableIn(mode)}
                    blockedMoveIds={blockedMoveIds}
                    onPoseCommit={handlePoseCommit}
                    onCommit={handleCommit}
                    onLiveChange={(id, patch) => setLivePatch({ id, ...patch })}
                    snapEnabled={stage.snapEnabled}
                    gridMm={stage.gridMm}
                    showGrid={stage.showGrid}
                    simplifiedView={stage.simplifiedView}
                    focusMovementCue={focusMovementCue}
                    poseByElement={poseByElement}
                    speakingElementIds={speakingElementIds}
                    onGhostMove={handleGhostMove}
                    placementDraft={
                      pendingProp
                        ? {
                            widthMm: pendingProp.config?.widthMm ?? PROP_DEFAULT_SIZE_MM.width,
                            heightMm: pendingProp.config?.heightMm ?? PROP_DEFAULT_SIZE_MM.height,
                          }
                        : null
                    }
                    onPlaceDraft={handlePlaceProp}
                    onCancelPlacement={() => setPendingProp(null)}
                  />
                ) : (
                  <BlockingStageViewer
                    state={stage.state}
                    showGrid={stage.showGrid}
                    simplifiedView={stage.simplifiedView}
                  />
                )
              ) : (
                <DotLoader size="large" />
              )}
              <BlockingStageControls
                snapEnabled={stage.snapEnabled}
                onToggleSnap={stage.toggleSnap}
                showGrid={stage.showGrid}
                onToggleShowGrid={stage.toggleShowGrid}
                simplifiedView={stage.simplifiedView}
                onToggleSimplifiedView={stage.toggleSimplifiedView}
                view3d={view3d}
                onToggleView3d={() => setView3d((v) => !v)}
                onFlipView={() => setViewOrientation((v) => (v === 0 ? 90 : 0))}
                viewOrientation={viewOrientation}
                onChangeFloorplan={canWriteStage ? () => setLibraryOpen(true) : undefined}
                onEditFloorplan={canWriteStage ? () => setFloorplanEditOpen(true) : undefined}
              />
            </div>
          </div>
        </div>
        <div
          className={
            timelinePosition === "top"
              ? `${styles.timelineSection} ${styles.timelineTop}`
              : styles.timelineSection
          }
        >
          {stage.loading ? (
            <div className={styles.timelineSkeleton} role="status" aria-label={t("common:loading")}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={styles.skeletonRow}>
                  <Skeleton variant="block" className={styles.skeletonLabel} />
                  <Skeleton variant="block" className={styles.skeletonTrack} />
                </div>
              ))}
            </div>
          ) : (
            <BlockingTimeline
              tracks={tracks}
              playheadMs={playheadMs}
              selectedCueId={selectedCueId}
              onSelectCue={handleSelectCue}
              onCueResize={handleCueResize}
              onSeek={handleSeek}
              onScrub={handleScrub}
              onAddMovementCue={handleAddMovementCueRange}
              onDragPreview={(cueId, range) =>
                setDragPreview(
                  range ? { cueId, startMs: range.startMs, durationMs: range.durationMs } : null,
                )
              }
              snapBypassModifier={modifiers.snapBypass}
              pinModifier={modifiers.pinFollowers}
              gridMs={gridMs}
              windowStartMs={viewWindow.startMs}
              windowEndMs={viewWindow.endMs}
              scrollRef={tracksScrollRef}
              playing={playing}
              onPlayPause={handlePlayPause}
              onStop={handleStop}
              onPreviousLine={handlePreviousLine}
              onNextLine={handleNextLine}
              onOpenPlaybackSettings={() => setPlaybackSettingsOpen(true)}
              playbackDisabled={focusMovementCue !== null}
            />
          )}
        </div>
      </div>
      <SidePanels
        panels={panels}
        dockClassName={styles.panels}
        overlayClassName={styles.panelsFloating}
        sheetMode={isNarrow}
        sheetClassName={styles.panelsSheet}
        slots={[
          ...(stage.state
            ? [
                {
                  id: "stageDirections" as const,
                  title: t("panels.stageDirections"),
                  icon: "staging" as const,
                  el: (
                    <BlockingStageDirectionsPanel
                      disabled={focusMovementCue !== null}
                      state={stage.state}
                      characters={scriptCharacters}
                      selectedId={stage.selectedId}
                      onSelect={handleSelectStageItem}
                      onAddCharacter={handleAddCharacter}
                      onCreateProp={handleCreateProp}
                      onDeleteSelected={handleDeleteSelected}
                      onSwitchConfiguration={handleSwitchConfiguration}
                      onUpdateConfiguration={handleUpdateConfiguration}
                      onAddConfiguration={handleAddConfiguration}
                      onRemoveConfiguration={handleRemoveConfiguration}
                      onMoveElement={handleMoveElement}
                      onSetOnStage={handleSetOnStage}
                      livePatch={livePatch}
                      onClose={() => setShowStageDirectionsPanel(false)}
                    />
                  ),
                },
              ]
            : []),
          {
            id: "cues",
            title: t("panels.cues"),
            icon: "planning" as const,
            el: (
              <BlockingCuesPanel
                movementTracks={movementTracks}
                lineTracks={lineTracks}
                playheadMs={playheadMs}
                gridMs={gridMs}
                stageElements={onStageElements}
                selectedCueId={selectedCueId}
                onSelectCue={handleSelectCue}
                disabled={mode === "playback"}
                onAddMovement={handleAddMovement}
                onCueRangeChange={handleCueRangeChange}
                onDeleteCue={handleDeleteCue}
                onRestoreTiming={handleRestoreTiming}
                dragPreview={dragPreview}
                pinFollowers={pinFollowers}
                onPinFollowersChange={setPinFollowers}
                onClose={() => setShowCuesPanel(false)}
              />
            ),
          },
        ]}
      />
      {playbackSettingsOpen ? (
        <BlockingPlaybackSettingsDialog
          onClose={() => setPlaybackSettingsOpen(false)}
          pxPerMs={pxPerMs}
          zoomLevels={TIMELINE_ZOOM_LEVELS}
          onZoomChange={setPxPerMs}
          wpm={wpm}
          onWpmChange={setWpm}
          playbackSpeed={playbackSpeed}
          playbackSpeeds={PLAYBACK_SPEEDS}
          onPlaybackSpeedChange={setPlaybackSpeed}
          disabled={focusMovementCue !== null}
        />
      ) : null}
      {libraryOpen && stage.state ? (
        <StageLibraryDialog
          currentPlanId={stage.state.plan.collectionStagePlanId ?? null}
          canWrite={canWriteStage}
          onClose={() => setLibraryOpen(false)}
          onApply={applyLibraryPlan}
        />
      ) : null}
      {floorplanEditOpen && stage.state ? (
        <FloorplanEditorDialog
          state={stage.state}
          onClose={() => setFloorplanEditOpen(false)}
          onSave={(next) => {
            stage.commit(next);
            setFloorplanEditOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

export default BlockingTab;
