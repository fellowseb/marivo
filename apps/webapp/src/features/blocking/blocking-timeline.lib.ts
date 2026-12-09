import { readWordCount } from "../script/script.utils";
import type {
  Cue,
  Keyframe,
  LineTimingOverride,
  MovementCueData,
  Pose,
  Timeline,
  Track,
} from "./blocking.models";
import { CUE_KIND_COLORS } from "./blocking.models";
import { DEFAULT_WPM, LINE_GAP_MS, TIMELINE_GRID_MS, TIMELINE_PX_PER_MS } from "./blocking.config";

interface LineLike {
  id: string;
  type: string;
  text: string;
  characters?: string[];
}

/** Lines longer than this get intra-line keyframes split on punctuation (#209). */
export const LONG_LINE_WORD_THRESHOLD = 15;

const PUNCTUATION_END = /[.,;:!?—…]["'”’]?$/;

/**
 * Split a long line into word segments at punctuation boundaries.
 * Returns one segment for short lines or lines without punctuation.
 */
function splitLineSegments(text: string): { wordOffset: number; words: number }[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= LONG_LINE_WORD_THRESHOLD) {
    return [{ wordOffset: 0, words: words.length }];
  }
  const segments: { wordOffset: number; words: number }[] = [];
  let offset = 0;
  let count = 0;
  for (const word of words) {
    count += 1;
    if (PUNCTUATION_END.test(word)) {
      segments.push({ wordOffset: offset, words: count });
      offset += count;
      count = 0;
    }
  }
  if (count > 0) segments.push({ wordOffset: offset, words: count });
  // no punctuation found: keep a single segment (no intra-line keyframes)
  if (segments.length <= 1) return [{ wordOffset: 0, words: words.length }];
  return segments;
}

/**
 * Generate keyframes from script lines (#209): one keyframe per chartext
 * line start, plus intra-line keyframes for lines longer than
 * LONG_LINE_WORD_THRESHOLD words, split on punctuation. Timings are not
 * resolved yet (startMs/durationMs = 0) — see computeTimings.
 */
export function generateKeyframes(lines: LineLike[]): Keyframe[] {
  const keyframes: Keyframe[] = [];
  let seq = 0;
  for (const line of lines) {
    if (line.type !== "chartext") continue;
    const segments = splitLineSegments(line.text);
    segments.forEach((seg, index) => {
      keyframes.push({
        id: `kf-${line.id}-${index}`,
        lineId: line.id,
        index,
        wordOffset: seg.wordOffset,
        segmentWords: seg.words,
        kind: index === 0 ? "lineStart" : "intraLine",
        startMs: 0,
        durationMs: 0,
      });
      seq += 1;
    });
  }
  return keyframes;
}

export interface TimingOverride {
  startMs?: number;
  durationMs?: number;
}

export interface TimingOpts {
  wpm?: number;
  overrides?: Record<string, TimingOverride>;
  gapMs?: number;
  /**
   * Per-line timing overrides (#211 amendment): a line with
   * `timingSource: "manual"` uses the stored `startMs`/`durationMs` for the
   * whole line cue (its intra-line keyframes collapse to zero duration) and
   * is laid out at its stored start.
   */
  lineOverrides?: Record<string, LineTimingOverride>;
}

/**
 * Resolve keyframe timings (#209): each segment lasts segmentWords / wpm,
 * laid out sequentially; manual overrides pin a keyframe's startMs and/or
 * durationMs. A pause of `gapMs` (default LINE_GAP_MS, #269) is inserted
 * before each new spoken line — not between a line's intra-line segments.
 * Returns the timeline with resolved startMs/durationMs.
 */
export function computeTimings(keyframes: Keyframe[], opts: TimingOpts = {}): Timeline {
  const wpm = opts.wpm ?? DEFAULT_WPM;
  const gapMs = opts.gapMs ?? LINE_GAP_MS;
  let cursor = 0;
  // line id of the manual line currently being laid out (its intra-line
  // keyframes collapse to zero duration so the line cue keeps the stored
  // manual duration)
  let manualLine: { lineId: string; startMs: number } | null = null;
  const resolved = keyframes.map((kf, i) => {
    const override = opts.overrides?.[kf.id];
    const lineOverride = opts.lineOverrides?.[kf.lineId];
    const wpmDurationMs = Math.round((kf.segmentWords / wpm) * 60 * 1000);
    if (lineOverride?.timingSource === "manual" && kf.kind === "lineStart") {
      // manual start is pinned but never allowed to overlap the previous
      // line's end: clamp to the cursor so cues on a track never collide
      const startMs =
        lineOverride.startMs !== undefined
          ? Math.max(lineOverride.startMs, cursor)
          : i > 0
            ? cursor + gapMs
            : cursor;
      const durationMs = lineOverride.durationMs ?? wpmDurationMs;
      manualLine = { lineId: kf.lineId, startMs };
      cursor = startMs + durationMs;
      return { ...kf, startMs, durationMs };
    }
    if (manualLine && kf.lineId === manualLine.lineId && kf.kind === "intraLine") {
      // collapse into the manual line cue: zero duration at the line's start
      return { ...kf, startMs: manualLine.startMs, durationMs: 0 };
    }
    manualLine = null;
    const durationMs = override?.durationMs ?? wpmDurationMs;
    let startMs = override?.startMs ?? cursor;
    if (override?.startMs === undefined && kf.kind === "lineStart" && i > 0) {
      startMs = cursor + gapMs;
    }
    cursor = startMs + durationMs;
    return { ...kf, startMs, durationMs };
  });
  return { keyframes: resolved, totalDurationMs: cursor };
}

/** Build a timeline from script lines: generate keyframes + resolve timings. */
export function buildTimeline(lines: LineLike[], opts: TimingOpts = {}): Timeline {
  return computeTimings(generateKeyframes(lines), opts);
}

/**
 * Reading progress (0..1) of a cue at the playhead (#269), or null when the
 * playhead is outside the cue (gap between lines, before/after the timeline).
 */
export function lineReadProgress(
  playheadMs: number,
  cue: { startMs: number; durationMs: number } | null | undefined,
): number | null {
  if (!cue || cue.durationMs <= 0) return null;
  if (playheadMs < cue.startMs || playheadMs >= cue.startMs + cue.durationMs) return null;
  return (playheadMs - cue.startMs) / cue.durationMs;
}

/**
 * The lineAudio cue "current" at the playhead (#269): the one containing it,
 * or — during the inter-line gap — the last one that ended, so the current
 * line/highlight carries over until the next line starts instead of
 * flickering off. Returns the cue and its reading progress (1 when carried
 * over a gap). Null before the first cue.
 */
export function currentLineAudioCue(
  tracks: Pick<Track, "kind" | "cues">[],
  playheadMs: number,
): { cue: Track["cues"][number]; progress: number } | null {
  const audioCues = tracks.filter((t) => t.kind === "lineAudio").flatMap((t) => t.cues);
  const containing = audioCues.find(
    (c) => playheadMs >= c.startMs && playheadMs < c.startMs + c.durationMs,
  );
  if (containing) {
    return { cue: containing, progress: lineReadProgress(playheadMs, containing) ?? 0 };
  }
  let last: Track["cues"][number] | undefined;
  for (const c of audioCues) {
    if (c.startMs + c.durationMs <= playheadMs && (!last || c.startMs > last.startMs)) last = c;
  }
  return last ? { cue: last, progress: 1 } : null;
}

/**
 * Word-boundary seeking across the line audio cues (#69): the timestamp of
 * the next/previous word relative to the playhead, or null when there is
 * nowhere to go. Targets are INTEGER timestamps so seeks land exactly on
 * them and consecutive presses never skip. The target for word i of W is
 * startMs + floor(i/W * durationMs) + 1: the highlight (currentReadWordIndex)
 * shows word i for progress p with ceil(p*W)-1 == i, i.e. p*W in (i, i+1],
 * and floor(i*dur/W)+1 always lands strictly inside that interval — a plain
 * round(i*dur/W) alternates above/below the exact boundary and the ceil()
 * then flips between word i-1 and i, making every other word appear skipped.
 * Navigation crosses line boundaries: at a line's last word, "next" continues
 * into the next line's first word; at the first word, "previous" goes to the
 * previous line's last word. Inter-line gaps need no special case: all word
 * starts before the playhead are simply skipped by the strict comparison.
 */
export interface WordNavCue {
  startMs: number;
  durationMs: number;
  text: string;
}

export function wordBoundaryMs(
  cues: WordNavCue[],
  playheadMs: number,
  direction: "previous" | "next",
): number | null {
  const sorted = cues
    .filter((c) => c.durationMs > 0 && readWordCount(c.text) > 0)
    .sort((a, b) => a.startMs - b.startMs);
  const wordStarts = (c: WordNavCue): number[] => {
    const w = readWordCount(c.text);
    return Array.from({ length: w }, (_, i) => c.startMs + Math.floor((i * c.durationMs) / w) + 1);
  };
  if (direction === "next") {
    for (const c of sorted) {
      const start = wordStarts(c).find((ws) => ws > playheadMs);
      if (start !== undefined) return start;
    }
    return null;
  }
  for (let j = sorted.length - 1; j >= 0; j--) {
    const prev = [...wordStarts(sorted[j])].reverse().find((ws) => ws < playheadMs);
    if (prev !== undefined) return prev;
  }
  return null;
}

/** Duration estimate of a line from its word count (WPM-based). */
export function estimateLineDurationMs(text: string, wpm: number = DEFAULT_WPM): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words === 0) return 0;
  return Math.round((words / wpm) * 60 * 1000);
}

/** Default duration cap for a newly added movement cue (10 s). */
export const MOVEMENT_CUE_DEFAULT_MS = 10_000;
/** Default translation of a newly added movement cue: 2 m in x. */
export const MOVEMENT_CUE_DEFAULT_DX_MM = 2_000;
/** Minimum cue duration in ms. */
export const MIN_CUE_MS = TIMELINE_GRID_MS;

function nextCueId(): string {
  return `cue-${crypto.randomUUID()}`;
}

export function lineTrackId(characterId: string): string {
  return `track-line-${characterId}`;
}
export function movementTrackId(elementId: string): string {
  return `track-movement-${elementId}`;
}

/**
 * Build the derived line-audio tracks (#249): one track per character that
 * has spoken (chartext) lines, each line's read-only cue assigned to its
 * first speaker. Timings come from the keyframe pipeline (#209); per-line
 * overrides (#211) make a cue manual (editable, stored startMs/durationMs).
 */
export function buildLineTracks(
  lines: LineLike[],
  characters: { id: string; label: string }[],
  opts: TimingOpts = {},
): Track[] {
  const timeline = buildTimeline(lines, opts);
  const byLine = new Map<string, { startMs: number; durationMs: number }>();
  for (const kf of timeline.keyframes) {
    const acc = byLine.get(kf.lineId) ?? { startMs: kf.startMs, durationMs: 0 };
    acc.durationMs += kf.durationMs;
    if (kf.kind === "lineStart") acc.startMs = kf.startMs;
    byLine.set(kf.lineId, acc);
  }
  const tracks = new Map<string, Track>();
  for (const line of lines) {
    if (line.type !== "chartext") continue;
    const speakerId = line.characters?.[0];
    if (!speakerId) continue;
    const timing = byLine.get(line.id);
    if (!timing || timing.durationMs <= 0) continue;
    const lineOverride = opts.lineOverrides?.[line.id];
    const timingSource = lineOverride?.timingSource ?? "wpm";
    let track = tracks.get(speakerId);
    if (!track) {
      const character = characters.find((c) => c.id === speakerId);
      track = {
        id: lineTrackId(speakerId),
        kind: "lineAudio",
        subjectId: speakerId,
        label: character?.label ?? speakerId,
        color: CUE_KIND_COLORS.lineAudio,
        cues: [],
      };
      tracks.set(speakerId, track);
    }
    track.cues.push({
      id: `cue-line-${line.id}`,
      trackId: track.id,
      startMs: timing.startMs,
      durationMs: timing.durationMs,
      kind: "lineAudio",
      data: { lineId: line.id, characters: line.characters ?? [] },
      // line cues are always editable in the UI (#211): the first edit flips
      // the cue to manual timing (persisted via lineTimings)
      editable: true,
      timingSource,
    });
  }
  return [...tracks.values()].map((track) => ({
    ...track,
    cues: [...track.cues].sort((a, b) => a.startMs - b.startMs),
  }));
}

/**
 * Build the movement tracks (#249): one track per on-stage element, carrying
 * the cues persisted in the stage plan state (matched by subjectId). Elements
 * without persisted cues get an empty track so the timeline shows them.
 */
export function buildMovementTracks(
  elements: { id: string; label: string }[],
  persisted: Track[] | undefined,
): Track[] {
  // empty tracks are hidden by default (#249): only elements with persisted
  // cues get a track (a track is created on demand when adding a cue)
  return elements.flatMap((el) => {
    const existing = persisted?.find((t) => t.kind === "movement" && t.subjectId === el.id);
    if (!existing || existing.cues.length === 0) return [];
    return [
      {
        id: movementTrackId(el.id),
        kind: "movement" as const,
        subjectId: el.id,
        label: el.label,
        color: CUE_KIND_COLORS.movement,
        cues: [...existing.cues].sort((a, b) => a.startMs - b.startMs),
      },
    ];
  });
}

/** px width of the resize handle drawn at each end of an editable cue (#249) */
export const CUE_HANDLE_PX = 8;

/**
 * Which resize handle is at canvas x, given the cue's pixel span [x0, x1]:
 * a CUE_HANDLE_PX-wide zone around each end, including the half sticking out
 * of the cue, so a handle is grabbable from slightly outside the cue too.
 * Read-only cues (lineAudio) have no handles.
 */
export function cueEdgeAt(
  x: number,
  x0: number,
  x1: number,
  editable: boolean,
): "left" | "right" | null {
  if (!editable) return null;
  if (x >= x0 - CUE_HANDLE_PX / 2 && x - x0 <= CUE_HANDLE_PX) return "left";
  if (x <= x1 + CUE_HANDLE_PX / 2 && x1 - x <= CUE_HANDLE_PX) return "right";
  return null;
}

/** Minimal 2D context surface used by paintCueKindIcon (testable with a mock). */
export interface CueKindIconCtx {
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  beginPath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fill(): void;
  save(): void;
  restore(): void;
}

/**
 * Draw the cue-kind glyph in front of a track name in the timeline gutter
 * (#211): a speech bubble with text lines for lineAudio tracks, a
 * dot-to-arrow for movement tracks. Matches the cueLine/cueMovement icons.
 * The glyph fits in a 10x10 box whose top-left is (x, cy - 5).
 */
export function paintCueKindIcon(ctx: CueKindIconCtx, kind: string, x: number, cy: number): void {
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.fillStyle = "#000000";
  ctx.lineWidth = 1.4;
  if (kind === "lineAudio") {
    // speech bubble
    ctx.beginPath();
    ctx.rect(x + 0.5, cy - 4.5, 9, 7);
    ctx.stroke();
    // bubble tail
    ctx.beginPath();
    ctx.moveTo(x + 2.5, cy + 2.5);
    ctx.lineTo(x + 2.5, cy + 5.5);
    ctx.lineTo(x + 5.5, cy + 2.5);
    ctx.stroke();
    // text lines inside the bubble
    ctx.beginPath();
    ctx.moveTo(x + 2.5, cy - 1.5);
    ctx.lineTo(x + 7.5, cy - 1.5);
    ctx.moveTo(x + 2.5, cy + 1);
    ctx.lineTo(x + 6, cy + 1);
    ctx.stroke();
  } else {
    // movement: start dot, shaft, arrow head
    ctx.beginPath();
    ctx.arc(x + 1.6, cy, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 4, cy);
    ctx.lineTo(x + 9.5, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 6.5, cy - 2.5);
    ctx.lineTo(x + 9.5, cy);
    ctx.lineTo(x + 6.5, cy + 2.5);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Map a canvas x (px) to a timestamp for the visible window. The time area
 * starts after the label gutter, so the mapping divides by
 * (canvasWidthPx - gutterPx) — NOT the full width (that mismatch made the
 * dragged handle drift away from the cursor). Inverse of the paint's toX.
 */
export function msAtCanvasX(
  x: number,
  canvasWidthPx: number,
  gutterPx: number,
  startMs: number,
  endMs: number,
): number {
  return startMs + ((x - gutterPx) / Math.max(1, canvasWidthPx - gutterPx)) * (endMs - startMs);
}

/** Map lineId -> startMs of its lineAudio cue (only speaking lines have one). */
export function lineStartMsByLineId(tracks: Track[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const track of tracks) {
    for (const cue of track.cues) {
      const lineId = cue.data?.lineId as string | undefined;
      if (cue.kind === "lineAudio" && lineId && !map.has(lineId)) map.set(lineId, cue.startMs);
    }
  }
  return map;
}

/**
 * Timestamp of a script line (#251): the line's own audio-cue start when it
 * is a speaking line; a non-speaking line (heading, didascalie) maps to the
 * NEXT speaking line's cue start (the moment its section begins); if there
 * is none after, fall back to the previous speaking line's start.
 */
export function timestampForLine(
  lineId: string,
  linesOrder: string[],
  cueStartByLineId: Map<string, number>,
): number | undefined {
  const idx = linesOrder.indexOf(lineId);
  if (idx === -1) return undefined;
  for (let i = idx; i < linesOrder.length; i++) {
    const t = cueStartByLineId.get(linesOrder[i]);
    if (t !== undefined) return t;
  }
  for (let i = idx - 1; i >= 0; i--) {
    const t = cueStartByLineId.get(linesOrder[i]);
    if (t !== undefined) return t;
  }
  return undefined;
}

/** Sorted, de-duplicated start times of all lineAudio cues (#269). */
export function lineCueStarts(tracks: Pick<Track, "kind" | "cues">[]): number[] {
  const starts = new Set<number>();
  for (const t of tracks) {
    if (t.kind !== "lineAudio") continue;
    for (const c of t.cues) starts.add(c.startMs);
  }
  return [...starts].sort((a, b) => a - b);
}

/**
 * "Previous line" target (#269): the current line's start — unless the
 * playhead is already at (or before) a line start, in which case the
 * previous line's start.
 */
export function previousLineStartMs(starts: number[], playheadMs: number): number | undefined {
  if (starts.length === 0) return undefined;
  const atOrBefore = starts.filter((s) => s <= playheadMs).pop();
  if (atOrBefore === undefined) return starts[0];
  if (atOrBefore === playheadMs) {
    const idx = starts.indexOf(atOrBefore);
    return starts[Math.max(0, idx - 1)];
  }
  return atOrBefore;
}

/** "Next line" target (#269): the first line start strictly after the playhead. */
export function nextLineStartMs(starts: number[], playheadMs: number): number | undefined {
  return starts.find((s) => s > playheadMs);
}

/** Cues (of the given tracks) active at a timestamp, optionally filtered by subject. */
/**
 * The movement cue covering (startMs <= ms < endMs) an element at a timestamp,
 * if any. While covered, the element's pose is owned by the movement — the
 * item is NOT movable in stage-item-selected mode there (#293, option A).
 */
export function movementCoveringAtMs(
  tracks: Track[],
  elementId: string,
  ms: number,
): Cue | undefined {
  const track = tracks.find((t) => t.kind === "movement" && t.subjectId === elementId);
  return track?.cues.find(
    (c) => c.kind === "movement" && ms >= c.startMs && ms < c.startMs + c.durationMs,
  );
}

/**
 * The last movement cue of an element that has ENDED at or before ms, if any.
 * After it ends, its `to` pose is kept until the next movement — so moving the
 * item there retargets this cue's `to` (#293, option C).
 */
export function lastMovementEndedAtMs(
  tracks: Track[],
  elementId: string,
  ms: number,
): Cue | undefined {
  // inside a movement the pose is interpolated (owned by the covering cue):
  // the kept-pose retarget rule does not apply there
  if (movementCoveringAtMs(tracks, elementId, ms)) return undefined;
  const track = tracks.find((t) => t.kind === "movement" && t.subjectId === elementId);
  if (!track) return undefined;
  const ended = track.cues
    .filter((c) => c.kind === "movement" && ms >= c.startMs + c.durationMs)
    .sort((a, b) => b.startMs - a.startMs);
  return ended[0];
}

export function cuesAtTime(tracks: Track[], ms: number, subjectId?: string): Cue[] {
  return tracks
    .filter((t) => !subjectId || t.subjectId === subjectId)
    .flatMap((t) => t.cues)
    .filter((cue) => ms >= cue.startMs && ms < cue.startMs + cue.durationMs)
    .sort((a, b) => a.startMs - b.startMs);
}

/** Interpolate an angle (deg) taking the shortest arc. */
export function lerpAngleDeg(a: number, b: number, t: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}

/** Interpolate a pose along a movement (linear; rotation takes the shortest arc). */
export function lerpPose(from: Pose, to: Pose, progress: number): Pose {
  return {
    xMm: from.xMm + (to.xMm - from.xMm) * progress,
    yMm: from.yMm + (to.yMm - from.yMm) * progress,
    rotationDeg: lerpAngleDeg(from.rotationDeg, to.rotationDeg, progress),
  };
}

/** how long a moving character takes to turn and face its trajectory (#249) */
export const MOVEMENT_FACE_ALIGN_MS = 200;

/**
 * Direction the character marker's orientation arrow points at node
 * rotation 0: the arrow tip is at local (0, +r), i.e. +y = 90deg in the
 * atan2(dy, dx) convention. So a marker with rotation R faces R + 90deg.
 */
export const CHARACTER_ARROW_FORWARD_DEG = 90;

/**
 * Heading (deg, 0 = +x axis) of the trajectory from -> to, or null when the
 * move has zero length (no direction to face).
 */
export function trajectoryHeadingDeg(from: Pose, to: Pose): number | null {
  const dx = to.xMm - from.xMm;
  const dy = to.yMm - from.yMm;
  if (dx === 0 && dy === 0) return null;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/**
 * Cubic ease-in-out applied to movement progress (#249): movements start and
 * end slowly, so characters accelerate into and decelerate out of a move.
 * Endpoints are exact: easeInOut(0) = 0, easeInOut(1) = 1, easeInOut(0.5) = 0.5.
 */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Add a movement cue to a track at `atMs` (#249). Length rule: the end is the
 * character's current audio-line end when `untilMs` is given, otherwise
 * min(next movement cue start on the track, atMs + 10s). The cue defaults to a
 * simple translation of 2 m in x from the given pose (which should be the
 * element's pose AT atMs). Returns the new track and the created cue.
 */
export function addMovementCue(
  track: Track,
  atMs: number,
  from: Pose,
  opts: {
    defaultDurationMs?: number;
    dxMm?: number;
    untilMs?: number;
    /** characters: the default end rotation faces the trajectory arrow along the move */
    faceTrajectory?: boolean;
  } = {},
): { track: Track; cue: Cue } {
  // the API schema requires integer ms (safeint): round everything, the
  // playhead can be fractional (seek/playback clock)
  const start = Math.round(atMs);
  const sorted = [...track.cues].sort((a, b) => a.startMs - b.startMs);
  const nextStart = sorted.find((c) => c.startMs >= start)?.startMs;
  const limit = Math.round(
    opts.untilMs ?? start + (opts.defaultDurationMs ?? MOVEMENT_CUE_DEFAULT_MS),
  );
  const endMs = Math.max(start + MIN_CUE_MS, Math.min(nextStart ?? Infinity, limit));
  const data: MovementCueData = {
    elementId: track.subjectId,
    from,
    to: { ...from, xMm: from.xMm + (opts.dxMm ?? MOVEMENT_CUE_DEFAULT_DX_MM) },
  };
  // for characters, the default end rotation faces the trajectory (arrow
  // forward is +y at rotation 0), so the marker does not snap when the cue
  // ends (it keeps facing the move direction)
  if (opts.faceTrajectory) {
    const heading = trajectoryHeadingDeg(from, data.to);
    if (heading !== null) data.to.rotationDeg = heading - CHARACTER_ARROW_FORWARD_DEG;
  }
  const cue: Cue = {
    id: nextCueId(),
    trackId: track.id,
    startMs: start,
    durationMs: endMs - start,
    kind: "movement",
    data: data as unknown as Record<string, unknown>,
    editable: true,
  };
  // chained endpoints: the cue after the new one starts where the new one
  // ends — its "from" becomes the new cue's "to"
  const after = sorted.find((c) => c.startMs >= start);
  const cues = track.cues.map((c) => {
    if (after && c.id === after.id && c.kind === "movement" && c.data) {
      const nd = c.data as unknown as MovementCueData;
      return { ...c, data: { ...nd, from: data.to } as unknown as Record<string, unknown> };
    }
    return c;
  });
  return { track: { ...track, cues: [...cues, cue] }, cue };
}

/**
 * Add a movement cue with an explicit [startMs, endMs] range (#211 two-click
 * creation on the track background): both ends are already snapped by the
 * caller. The "from" pose should be the element's pose at startMs; the "to"
 * defaults to a 2 m translation in x, with the character facing the
 * trajectory when requested. Chained endpoints: a following cue's "from"
 * becomes the new cue's "to".
 */
export function addMovementCueRange(
  track: Track,
  startMs: number,
  endMs: number,
  from: Pose,
  opts: { faceTrajectory?: boolean; dxMm?: number } = {},
): { track: Track; cue: Cue } {
  const start = Math.round(startMs);
  const end = Math.max(start + MIN_CUE_MS, Math.round(endMs));
  const data: MovementCueData = {
    elementId: track.subjectId,
    from,
    to: { ...from, xMm: from.xMm + (opts.dxMm ?? MOVEMENT_CUE_DEFAULT_DX_MM) },
  };
  if (opts.faceTrajectory) {
    const heading = trajectoryHeadingDeg(from, data.to);
    if (heading !== null) data.to.rotationDeg = heading - CHARACTER_ARROW_FORWARD_DEG;
  }
  const cue: Cue = {
    id: nextCueId(),
    trackId: track.id,
    startMs: start,
    durationMs: end - start,
    kind: "movement",
    data: data as unknown as Record<string, unknown>,
    editable: true,
  };
  const sorted = [...track.cues].sort((a, b) => a.startMs - b.startMs);
  const after = sorted.find((c) => c.startMs >= start);
  const cues = track.cues.map((c) => {
    if (after && c.id === after.id && c.kind === "movement" && c.data) {
      const nd = c.data as unknown as MovementCueData;
      return { ...c, data: { ...nd, from: data.to } as unknown as Record<string, unknown> };
    }
    return c;
  });
  return { track: { ...track, cues: [...cues, cue] }, cue };
}

/**
 * Resize a cue's right edge (#249): the new end snaps to the grid (unless
 * bypassed) and cues on the track that would overlap are pushed to the right,
 * cascading. Cues never overlap on a track.
 */
export function resizeCueRight(
  track: Track,
  cueId: string,
  newEndMs: number,
  gridMs: number = TIMELINE_GRID_MS,
  bypass = false,
): Track {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || !cue.editable) return track;
  const end = Math.max(cue.startMs + MIN_CUE_MS, snapMs(newEndMs, gridMs, bypass));
  const others = track.cues.filter((c) => c.id !== cueId).sort((a, b) => a.startMs - b.startMs);
  const moved = new Map<string, number>(); // cueId -> new startMs
  // wall = end of the resized cue; every later cue that starts before the
  // wall is pushed right, cascading
  let cursor = end;
  for (const other of others) {
    if (other.startMs < cue.startMs) continue; // cue before: untouched
    const newStart = Math.max(other.startMs, cursor);
    if (newStart !== other.startMs) moved.set(other.id, newStart);
    cursor = newStart + other.durationMs;
  }
  // no-op (handle clicked without dragging, or snapped back to the same grid
  // cell): return the SAME reference so callers can skip committing
  if (end === cue.startMs + cue.durationMs && moved.size === 0) return track;
  return {
    ...track,
    cues: track.cues.map((c) => {
      if (c.id === cueId) return { ...c, durationMs: end - c.startMs };
      const newStart = moved.get(c.id);
      return newStart === undefined ? c : { ...c, startMs: newStart };
    }),
  };
}

/**
 * Resize a cue's left edge (#249): the new start snaps to the grid (unless
 * bypassed) and is clamped after the previous cue's end so cues never overlap.
 */
export function resizeCueLeft(
  track: Track,
  cueId: string,
  newStartMs: number,
  gridMs: number = TIMELINE_GRID_MS,
  bypass = false,
): Track {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || !cue.editable) return track;
  const prevEnd = Math.max(
    0,
    ...track.cues
      .filter((c) => c.id !== cueId && c.startMs < cue.startMs)
      .map((c) => c.startMs + c.durationMs),
  );
  const start = Math.min(
    Math.max(prevEnd, snapMs(newStartMs, gridMs, bypass)),
    cue.startMs + cue.durationMs - MIN_CUE_MS,
  );
  // no-op: same reference so callers can skip committing
  if (start === cue.startMs) return track;
  return {
    ...track,
    cues: track.cues.map((c) =>
      c.id === cueId ? { ...c, startMs: start, durationMs: c.startMs + c.durationMs - start } : c,
    ),
  };
}

/**
 * Move a cue's start keeping its duration (the inspector "from" field),
 * clamped between the previous cue's end and the next cue's start so cues
 * never overlap.
 */
export function moveCueStart(
  track: Track,
  cueId: string,
  newStartMs: number,
  gridMs: number = TIMELINE_GRID_MS,
  bypass = false,
): Track {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || !cue.editable) return track;
  const prevEnd = Math.max(
    0,
    ...track.cues
      .filter((c) => c.id !== cueId && c.startMs < cue.startMs)
      .map((c) => c.startMs + c.durationMs),
  );
  const nextStart = Math.min(
    Infinity,
    ...track.cues.filter((c) => c.id !== cueId && c.startMs > cue.startMs).map((c) => c.startMs),
  );
  const start = Math.min(
    Math.max(prevEnd, snapMs(newStartMs, gridMs, bypass)),
    Math.max(prevEnd, nextStart - cue.durationMs),
  );
  return {
    ...track,
    cues: track.cues.map((c) => (c.id === cueId ? { ...c, startMs: start } : c)),
  };
}

/**
 * Resolved pose of an element at a timestamp (#249): while the playhead is
 * inside one of its movement cues, the interpolated pose (eased in/out) with
 * the marker FACING the trajectory (turning during the first
 * MOVEMENT_FACE_ALIGN_MS); after a cue ends,
 * its "to" pose is KEPT until the next movement (or the end of the timeline).
 * Returns undefined when the element has no movement cue at or before `ms`.
 */
export function movementPoseAtTime(
  tracks: Track[],
  elementId: string,
  ms: number,
  opts: { faceTrajectory?: boolean } = {},
): Pose | undefined {
  const track = tracks.find((t) => t.kind === "movement" && t.subjectId === elementId);
  if (!track) return undefined;
  const sorted = [...track.cues].sort((a, b) => a.startMs - b.startMs);
  let lastTo: Pose | undefined;
  for (const cue of sorted) {
    if (cue.kind !== "movement" || !cue.data) continue;
    const data = cue.data as unknown as MovementCueData;
    if (ms >= cue.startMs && ms < cue.startMs + cue.durationMs) {
      const t = ms - cue.startMs;
      const D = cue.durationMs;
      // characters face the trajectory (#249): the marker arrow points +y at
      // rotation 0, so the rotation that faces heading H is H - 90.
      const heading = opts.faceTrajectory ? trajectoryHeadingDeg(data.from, data.to) : null;
      let progress = easeInOut(t / D);
      let rotOverride: number | null = null;
      if (heading !== null) {
        const facing = heading - CHARACTER_ARROW_FORWARD_DEG;
        if (D > 2 * MOVEMENT_FACE_ALIGN_MS) {
          // the entering/leaving rotations happen strictly BEFORE and AFTER
          // the translation — NEVER while moving: turn in place during the
          // first MOVEMENT_FACE_ALIGN_MS (progress pinned to 0), translate in
          // between (rotation constant = facing), then turn in place to the
          // cue's (editable) end rotation during the last
          // MOVEMENT_FACE_ALIGN_MS (progress pinned to 1)
          if (t <= MOVEMENT_FACE_ALIGN_MS) {
            progress = 0;
            rotOverride = lerpAngleDeg(
              data.from.rotationDeg,
              facing,
              easeInOut(t / MOVEMENT_FACE_ALIGN_MS),
            );
          } else if (t >= D - MOVEMENT_FACE_ALIGN_MS) {
            progress = 1;
            // leave window runs 0 -> 1 (facing at D-ALIGN, end rotation at
            // D) via the shortest arc — no snap at the boundary, no flicker
            rotOverride = lerpAngleDeg(
              facing,
              data.to.rotationDeg,
              easeInOut((t - (D - MOVEMENT_FACE_ALIGN_MS)) / MOVEMENT_FACE_ALIGN_MS),
            );
          } else {
            progress = easeInOut((t - MOVEMENT_FACE_ALIGN_MS) / (D - 2 * MOVEMENT_FACE_ALIGN_MS));
            rotOverride = facing;
          }
        } else {
          // cue too short for separate phases: rotate across the whole cue,
          // split at the midpoint (continuous there: both halves = facing)
          rotOverride =
            t <= D / 2
              ? lerpAngleDeg(data.from.rotationDeg, facing, easeInOut(t / (D / 2)))
              : lerpAngleDeg(facing, data.to.rotationDeg, easeInOut((t - D / 2) / (D / 2)));
        }
      }
      const pose = lerpPose(data.from, data.to, progress);
      if (rotOverride !== null) pose.rotationDeg = rotOverride;
      return pose;
    }
    if (cue.startMs + cue.durationMs <= ms) lastTo = data.to;
  }
  return lastTo;
}

/** Update a movement cue's endpoint pose ("from" or "to") by dragging its ghost (#249). */
export function moveCueEndpoint(
  track: Track,
  cueId: string,
  which: "from" | "to",
  pose: Pose,
): Track {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || cue.kind !== "movement" || !cue.data) return track;
  const data = cue.data as unknown as MovementCueData;
  // chained endpoints (#249): a cue's "to" IS the next cue's "from" and
  // vice versa — updating one updates the adjacent cue's opposite endpoint
  const sorted = [...track.cues].sort((a, b) => a.startMs - b.startMs);
  const idx = sorted.findIndex((c) => c.id === cueId);
  const neighbor = which === "to" ? sorted[idx + 1] : sorted[idx - 1];
  const neighborWhich = which === "to" ? ("from" as const) : ("to" as const);
  return {
    ...track,
    cues: track.cues.map((c) => {
      if (c.id === cueId) {
        return { ...c, data: { ...data, [which]: pose } as unknown as Record<string, unknown> };
      }
      if (neighbor && c.id === neighbor.id && c.kind === "movement" && c.data) {
        const nd = c.data as unknown as MovementCueData;
        return {
          ...c,
          data: { ...nd, [neighborWhich]: pose } as unknown as Record<string, unknown>,
        };
      }
      return c;
    }),
  };
}

/** Set a cue's range from the inspector panel (from/to in ms): "from" moves the cue (duration kept), "to" resizes the right edge (pushing later cues). */
export function setCueRange(
  track: Track,
  cueId: string,
  range: { startMs?: number; endMs?: number },
  gridMs: number = TIMELINE_GRID_MS,
): Track {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue || !cue.editable) return track;
  let next = track;
  if (range.startMs !== undefined) next = moveCueStart(next, cueId, range.startMs, gridMs, true);
  if (range.endMs !== undefined) next = resizeCueRight(next, cueId, range.endMs, gridMs, true);
  return next;
}

/** Total timeline duration in ms (end of the last cue). */
export function timelineDurationMs(tracks: Track[]): number {
  return tracks.reduce(
    (max, track) => Math.max(max, ...track.cues.map((cue) => cue.startMs + cue.durationMs), 0),
    0,
  );
}

/** Snap a ms value to the grid, unless bypassed. */
export function snapMs(valueMs: number, gridMs: number, bypass: boolean): number {
  if (bypass || gridMs <= 0) return Math.round(valueMs);
  return Math.round(valueMs / gridMs) * gridMs;
}

/**
 * Clamp a line cue's edited range so it never collides with the other cues on
 * its track (#211): the start stays after the previous cue's end, the end
 * before the next cue's start. Returns integer ms.
 */
export function clampLineRangeToTrack(
  track: Track,
  cueId: string,
  startMs: number,
  durationMs: number,
): { startMs: number; durationMs: number } {
  const cue = track.cues.find((c) => c.id === cueId);
  if (!cue)
    return {
      startMs: Math.round(startMs),
      durationMs: Math.max(MIN_CUE_MS, Math.round(durationMs)),
    };
  const others = track.cues.filter((c) => c.id !== cueId);
  const prevEnd = Math.max(
    0,
    ...others.filter((c) => c.startMs < cue.startMs).map((c) => c.startMs + c.durationMs),
  );
  const nextStart = Math.min(
    Infinity,
    ...others.filter((c) => c.startMs > cue.startMs).map((c) => c.startMs),
  );
  const maxStart = nextStart === Infinity ? Infinity : Math.max(prevEnd, nextStart - MIN_CUE_MS);
  const start = Math.min(Math.max(prevEnd, Math.round(startMs)), maxStart);
  const end = Math.min(nextStart, start + Math.max(MIN_CUE_MS, Math.round(durationMs)));
  return { startMs: start, durationMs: Math.max(MIN_CUE_MS, end - start) };
}

/**
 * Format a ms timestamp as seconds with centisecond (1/100s) precision,
 * e.g. 12345 -> "12.35". Shared by the Playback panel timestamp and the Cues
 * panel from/to fields so both show the same digits and unit (#249).
 */
export function formatMsAsSeconds(ms: number): string {
  return (ms / 1000).toFixed(2);
}

/**
 * Snap/grid step (ms) for a given zoom (px per ms), so grid marks stay
 * ~25px+ apart on the ruler. At the default 0.05 px/ms this is 500ms; zoomed
 * all the way in (4 px/ms) it goes down to 10ms = 1/100th of a second.
 */
export function gridMsForZoom(pxPerMs: number): number {
  const steps = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000];
  return steps.find((s) => s * pxPerMs >= 25) ?? 60000;
}

/**
 * Visible time window from a horizontal scroll position, expanded by the
 * preload margin on both sides. Used to render only what's near the viewport.
 */
export function visibleWindowMs(
  scrollLeftPx: number,
  clientWidthPx: number,
  totalMs: number,
  preloadMs: number,
): { startMs: number; endMs: number } {
  const startMs = Math.max(0, scrollLeftPx / TIMELINE_PX_PER_MS - preloadMs);
  const endMs = Math.min(totalMs, (scrollLeftPx + clientWidthPx) / TIMELINE_PX_PER_MS + preloadMs);
  return { startMs, endMs };
}

/** Cues of a track intersecting [startMs, endMs]. */
export function cuesInWindow(track: Track, startMs: number, endMs: number): Cue[] {
  return track.cues.filter((cue) => cue.startMs < endMs && cue.startMs + cue.durationMs > startMs);
}
