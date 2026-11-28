/** Timeline editing grid in ms — cues snap to it unless the user holds the bypass key. */
export const TIMELINE_GRID_MS = 500;

/** Horizontal scale of the timeline canvas: pixels per millisecond (50 px/s). */
export const TIMELINE_PX_PER_MS = 0.05;

/**
 * Rendering window: only cues/lines intersecting the visible time range
 * (expanded by this preload margin on both sides) are rendered.
 */
export const PRELOAD_MS = 5000;

/** Max canvas backing width in px (browser canvas limit guard). */
export const MAX_CANVAS_WIDTH_PX = 4096;

/** Default speech rate used to estimate line durations before audio exists (see #209). */
export const DEFAULT_WPM = 140;

/** Max height of the vertical-scrollable track list, in px. */

/** Stage editor colors (Konva needs concrete colors, not CSS vars). */
export const STAGE_COLORS = {
  floorFill: "#f7f3ea", // audience area
  stageFloorFill: "#f4e7d9", // stage playing area, between the walls
  floorStroke: "#9ca3af",
  wallFill: "#000000",
  wallStroke: "#000000",
  backgroundStroke: "#6b7280",
  backgroundFill: "rgba(107, 114, 128, 0.08)",
  armchairSeat: "#b91c1c", // velvet red
  armchairBack: "#7f1d1d", // darker velvet red
  character: "#3b82f6",
  prop: "#f97316",
  selected: "#666666",
  hover: "#374151",
  label: "#111827",
} as const;

/** Empty margin kept around the plan when fitting it to the viewport, in px. */
export const STAGE_VIEW_MARGIN_PX = 16;

/** Character marker radius in mm (displayed as a circle). */
export const STAGE_CHARACTER_RADIUS_MM = 400;
