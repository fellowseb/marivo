import {
  defaultPanelsLayout as defaultSharedPanelsLayout,
  loadPanelsLayout as loadSharedPanelsLayout,
  savePanelsLayout as saveSharedPanelsLayout,
  type PanelPosition,
  type PanelsDockMode,
  type PanelsLayout,
} from "../../components/panels-layout.lib";

/** Panels of the Blocking page's side dock (#253). */
export const BLOCKING_PANEL_IDS = [
  "playback",
  "navigate",
  "viewer",
  "stage",
  "stageDirections",
  "cues",
] as const;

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
