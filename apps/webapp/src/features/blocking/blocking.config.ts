/** Timeline editing grid in ms — cues snap to it unless the user holds the bypass key. */
export const TIMELINE_GRID_MS = 500;

/**
 * Shared hairline color for everything structural on the timeline canvas:
 * ruler grid marks (ticks), the "Ns" second labels, the gutter separator
 * and the outline of each track row — all the same color by design.
 */
export const TIMELINE_HAIRLINE_COLOR = "#6d4c2f";

/** Horizontal scale of the timeline canvas: pixels per millisecond (50 px/s). */
export const TIMELINE_PX_PER_MS = 0.05;

/**
 * Selectable timeline resolutions (px per ms), from zoomed out to zoomed in.
 * At the max level (4 px/ms) a 800px viewport shows 200ms, so the 10ms
 * (1/100th of a second) precision is visible and editable.
 */
export const TIMELINE_ZOOM_LEVELS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 4] as const;

/**
 * Rendering window: only cues/lines intersecting the visible time range
 * (expanded by this preload margin on both sides) are rendered.
 */
export const PRELOAD_MS = 5000;

/** Max canvas backing width in px (browser canvas limit guard). */
export const MAX_CANVAS_WIDTH_PX = 4096;

/**
 * Current device pixel ratio, capped to [1, 3] — the same cap the timeline
 * canvas uses. Konva captures window.devicePixelRatio once at import into
 * Konva.pixelRatio, so this must be re-read and re-applied when it changes
 * (browser zoom, moving the window to another monitor) to keep the stage
 * canvas backing store sharp (#211).
 */
export function stageDevicePixelRatio(): number {
  return Math.max(1, Math.min(3, window.devicePixelRatio || 1));
}

/** Default speech rate used to estimate line durations before audio exists (see #209). */
export const DEFAULT_WPM = 140;

/**
 * Default pause between two consecutive spoken lines, in ms (#269). Applied
 * when resolving keyframe timings; configurable per call via
 * `computeTimings`/`buildTimeline` `opts.gapMs`.
 */
export const LINE_GAP_MS = 500;

/** Max height of the vertical-scrollable track list, in px. */

/** Stage editor colors (Konva needs concrete colors, not CSS vars). */
export const STAGE_COLORS = {
  floorFill: "#f7f3ea", // audience area
  stageFloorFill: "#f4e7d9", // stage playing area, between the walls
  floorStroke: "#9ca3af",
  grid: "#9ca3af", // snap-grid overlay lines on the 2D view (#312)
  wallFill: "#000000",
  wallStroke: "#000000",
  backgroundStroke: "#6b7280",
  backgroundFill: "rgba(107, 114, 128, 0.08)",
  armchairSeat: "#b91c1c", // velvet red
  curtain: "#b91c1c", // velvet red curtain walls (#356)
  stageArea: "#9333ea", // purple stage-area outline + front marker (#356)
  armchairBack: "#7f1d1d", // darker velvet red
  character: "#3b82f6",
  prop: "#f97316",
  selected: "#666666",
  hover: "#666666",
  // "current" highlight (speaking character in 2D, current lineAudio cue on
  // the timeline): same colors as the Script viewer's .current line —
  // accent border + accent at 13% fill (--color-accent / --color-accent-a13)
  current: "#1f313c",
  currentFill: "rgba(31, 49, 60, 0.13)",
  // placement ghosts (#330): bright orange so they read on the black walls
  // and the beige floor alike (the brand petrol is invisible on walls)
  placementGhost: "#f97316",
  label: "#111827",
} as const;

/** Empty margin kept around the plan when fitting it to the viewport, in px. */
export const STAGE_VIEW_MARGIN_PX = 16;

/** Character marker radius in mm (displayed as a circle). */
export const STAGE_CHARACTER_RADIUS_MM = 400;
