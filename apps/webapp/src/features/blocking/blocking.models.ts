/**
 * Blocking domain models. Time unit on the timeline is the **millisecond**.
 */

/** The two track groups of the timeline (#249): lines and movements. */
export type TrackKind = "lineAudio" | "movement";

export type CueKind = TrackKind;

/** A 2D pose of a stage element (position + orientation). */
export interface Pose {
  xMm: number;
  yMm: number;
  rotationDeg: number;
}

export interface Cue {
  id: string;
  trackId: string;
  /** absolute start on the timeline, in ms */
  startMs: number;
  /** duration in ms; edges are resizable */
  durationMs: number;
  kind: CueKind;
  data?: Record<string, unknown>;
  /** lineAudio cues are generated and not editable, unless manual timing (#211) */
  editable: boolean;
  /**
   * Per-cue timing source for lineAudio cues (#211 amendment): "wpm" cues are
   * derived from the line's word count x the WPM setting; "manual" cues use
   * the persisted startMs/durationMs and are editable. Undefined for movement cues.
   */
  timingSource?: "wpm" | "manual";
}

/**
 * Persisted per-line timing override for a derived lineAudio cue (#211),
 * stored in the stage-plan state under `lineTimings` keyed by script line id.
 */
export interface LineTimingOverride {
  timingSource: "wpm" | "manual";
  startMs?: number;
  durationMs?: number;
}

export interface MovementCueData {
  elementId: string;
  from: Pose;
  to: Pose;
}

export interface Track {
  id: string;
  kind: TrackKind;
  /** the subject this track belongs to: script character id (lineAudio) or stage element id (movement) */
  subjectId: string;
  label: string;
  color: string;
  cues: Cue[];
}

export const CUE_KIND_COLORS: Record<CueKind, string> = {
  lineAudio: "#9ca3af", // gray
  movement: "#3b82f6", // blue
};

/**
 * Keyframe (#209): a timing marker derived from a script line. One keyframe
 * per line start; long lines get extra intra-line keyframes split on
 * punctuation. `startMs`/`durationMs` are resolved by `computeTimings`.
 */
export interface Keyframe {
  id: string;
  lineId: string;
  /** ordinal of this keyframe within its line (0 = line start) */
  index: number;
  /** word offset within the line (0 = line start) */
  wordOffset: number;
  /** number of words from this keyframe to the next one of the same line */
  segmentWords: number;
  kind: "lineStart" | "intraLine";
  startMs: number;
  durationMs: number;
}

export interface Timeline {
  keyframes: Keyframe[];
  totalDurationMs: number;
}
