import {
  defaultPanelsLayout as defaultSharedPanelsLayout,
  loadPanelsLayout as loadSharedPanelsLayout,
  savePanelsLayout as saveSharedPanelsLayout,
  type PanelPosition,
  type PanelsDockMode,
  type PanelsLayout,
} from "../../components/panels-layout.lib";

/** Panels of the Blocking page's side dock (#253). The former Viewer and
 * Floorplan panels moved into the 2D view cog menu, the Playback panel into
 * the timeline playback-settings dialog, and the Navigate panel into the
 * script breadcrumb overlay (#312). */
export const BLOCKING_PANEL_IDS = ["stageDirections", "cues"] as const;

export type BlockingPanelId = (typeof BLOCKING_PANEL_IDS)[number];

export const PANELS_LAYOUT_STORAGE_KEY = "marivo:blocking-panels-layout";

export type { PanelPosition, PanelsDockMode, PanelsLayout };

export function defaultPanelsLayout(): PanelsLayout {
  return defaultSharedPanelsLayout(BLOCKING_PANEL_IDS);
}

export function loadPanelsLayout(): PanelsLayout {
  return loadSharedPanelsLayout(PANELS_LAYOUT_STORAGE_KEY, BLOCKING_PANEL_IDS);
}

export function savePanelsLayout(layout: PanelsLayout): void {
  saveSharedPanelsLayout(PANELS_LAYOUT_STORAGE_KEY, layout);
}
