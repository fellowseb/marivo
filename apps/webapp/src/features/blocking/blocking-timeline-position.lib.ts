export type TimelinePosition = "top" | "bottom";

export const TIMELINE_POSITION_STORAGE_KEY = "marivo:blocking-timeline-position";

const POSITIONS: TimelinePosition[] = ["top", "bottom"];

/** persisted timeline position setting (#312): "top" (above the script + 2D
 * view, the historical layout) or "bottom" (strip below them). Default: bottom */
export function loadTimelinePosition(): TimelinePosition {
  try {
    const raw = window.localStorage.getItem(TIMELINE_POSITION_STORAGE_KEY);
    if (raw && (POSITIONS as string[]).includes(raw)) return raw as TimelinePosition;
  } catch {
    // storage unavailable (quota / privacy mode): fall back to default
  }
  return "bottom";
}

export function saveTimelinePosition(position: TimelinePosition): void {
  try {
    window.localStorage.setItem(TIMELINE_POSITION_STORAGE_KEY, position);
  } catch {
    // ignore: the setting just won't persist
  }
}
