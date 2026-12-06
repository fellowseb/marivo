import { logger } from "../../lib/logger";

/** Panels of the Blocking page's side dock (#253). */
export const BLOCKING_PANEL_IDS = [
  "playback",
  "navigate",
  "stageDirections",
  "viewer",
  "cues",
] as const;

export type BlockingPanelId = (typeof BLOCKING_PANEL_IDS)[number];

/** Where the panels dock sits: left/right of the workspace, or floating over it. */
export type PanelsDockMode = "left" | "right" | "float";

export interface PanelPosition {
  x: number;
  y: number;
}

export interface PanelsLayout {
  dockMode: PanelsDockMode;
  /** per-panel visibility (floating mode: shown/hidden; docked mode: all stay in the dock) */
  visible: Record<BlockingPanelId, boolean>;
  /** per-panel collapsed state (docked mode: the cross collapses instead of closing) */
  collapsed: Record<BlockingPanelId, boolean>;
  /** per-panel position in floating mode (px, relative to the workspace overlay) */
  positions: Partial<Record<BlockingPanelId, PanelPosition>>;
}

export const PANELS_LAYOUT_STORAGE_KEY = "marivo:blocking-panels-layout";

export function defaultPanelsLayout(): PanelsLayout {
  return {
    dockMode: "right",
    visible: {
      playback: true,
      navigate: true,
      stageDirections: true,
      viewer: true,
      cues: true,
    },
    collapsed: {
      playback: false,
      navigate: false,
      stageDirections: false,
      viewer: false,
      cues: false,
    },
    positions: {},
  };
}

function isDockMode(v: unknown): v is PanelsDockMode {
  return v === "left" || v === "right" || v === "float";
}

function readBoolRecord(v: unknown, fallback: Record<BlockingPanelId, boolean>) {
  const out = { ...fallback };
  if (v && typeof v === "object") {
    for (const id of BLOCKING_PANEL_IDS) {
      const val = (v as Record<string, unknown>)[id];
      if (typeof val === "boolean") out[id] = val;
    }
  }
  return out;
}

function readPositions(v: unknown): Partial<Record<BlockingPanelId, PanelPosition>> {
  const out: Partial<Record<BlockingPanelId, PanelPosition>> = {};
  if (v && typeof v === "object") {
    for (const id of BLOCKING_PANEL_IDS) {
      const val = (v as Record<string, unknown>)[id];
      if (
        val &&
        typeof val === "object" &&
        typeof (val as Record<string, unknown>).x === "number" &&
        typeof (val as Record<string, unknown>).y === "number"
      ) {
        out[id] = { x: (val as PanelPosition).x, y: (val as PanelPosition).y };
      }
    }
  }
  return out;
}

/** Load the persisted panels layout; corrupt/partial data falls back to defaults. */
export function loadPanelsLayout(): PanelsLayout {
  const defaults = defaultPanelsLayout();
  try {
    const raw = localStorage.getItem(PANELS_LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PanelsLayout>;
    return {
      dockMode: isDockMode(parsed.dockMode) ? parsed.dockMode : defaults.dockMode,
      visible: readBoolRecord(parsed.visible, defaults.visible),
      collapsed: readBoolRecord(parsed.collapsed, defaults.collapsed),
      positions: readPositions(parsed.positions),
    };
  } catch (error) {
    logger.warn("failed to load blocking panels layout from localStorage", { error });
    return defaults;
  }
}

export function savePanelsLayout(layout: PanelsLayout): void {
  try {
    localStorage.setItem(PANELS_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch (error) {
    logger.warn("failed to save blocking panels layout to localStorage", { error });
  }
}
