import { logger } from "../lib/logger";
import { safeSetItem } from "../lib/safe-storage";

/** Where the side panels dock sits: left/right of the workspace, or floating over it. */
export type PanelsDockMode = "left" | "right" | "float";

export interface PanelPosition {
  x: number;
  y: number;
}

export interface PanelsLayout {
  dockMode: PanelsDockMode;
  /** collapsed state of the panels while docked (shared by the left/right
      modes; in the dock all panels stay visible and toggle collapsed) */
  collapsed: Record<string, boolean>;
  /** floating mode: which panels are shown. Kept per-mode so switching
      back and forth with a docked mode never loses it */
  floatVisible: Record<string, boolean>;
  /** floating mode: panel positions (px, relative to the workspace overlay) */
  positions: Partial<Record<string, PanelPosition>>;
  /** issue 325: phone sheet mode — the single expanded panel (accordion);
      null means every panel is collapsed to its header */
  activePanel: string | null;
}

export interface PanelsLayoutDefaults {
  dockMode?: PanelsDockMode;
  /** default visibility in floating mode (docked modes always show all panels) */
  floatVisible?: boolean;
}

export function defaultPanelsLayout(
  panelIds: readonly string[],
  defaults: PanelsLayoutDefaults = {},
): PanelsLayout {
  const floatVisible = defaults.floatVisible ?? true;
  return {
    dockMode: defaults.dockMode ?? "right",
    collapsed: Object.fromEntries(panelIds.map((id) => [id, false])),
    floatVisible: Object.fromEntries(panelIds.map((id) => [id, floatVisible])),
    positions: {},
    activePanel: null,
  };
}

function isDockMode(v: unknown): v is PanelsDockMode {
  return v === "left" || v === "right" || v === "float";
}

function readBoolRecord(
  v: unknown,
  fallback: Record<string, boolean>,
  panelIds: readonly string[],
): Record<string, boolean> {
  const out = { ...fallback };
  if (v && typeof v === "object") {
    for (const id of panelIds) {
      const val = (v as Record<string, unknown>)[id];
      if (typeof val === "boolean") out[id] = val;
    }
  }
  return out;
}

function readPositions(
  v: unknown,
  panelIds: readonly string[],
): Partial<Record<string, PanelPosition>> {
  const out: Partial<Record<string, PanelPosition>> = {};
  if (v && typeof v === "object") {
    for (const id of panelIds) {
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
export function loadPanelsLayout(
  storageKey: string,
  panelIds: readonly string[],
  defaults?: PanelsLayoutDefaults,
): PanelsLayout {
  const base = defaultPanelsLayout(panelIds, defaults);
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PanelsLayout>;
    return {
      dockMode: isDockMode(parsed.dockMode) ? parsed.dockMode : base.dockMode,
      collapsed: readBoolRecord(parsed.collapsed, base.collapsed, panelIds),
      floatVisible: readBoolRecord(parsed.floatVisible, base.floatVisible, panelIds),
      positions: readPositions(parsed.positions, panelIds),
      activePanel:
        typeof parsed.activePanel === "string" && panelIds.includes(parsed.activePanel)
          ? parsed.activePanel
          : null,
    };
  } catch (error) {
    logger.warn("failed to load panels layout from localStorage", { storageKey, error });
    return base;
  }
}

export function savePanelsLayout(storageKey: string, layout: PanelsLayout): void {
  try {
    // safeSetItem evicts old script-state cache entries if the quota is full
    safeSetItem(storageKey, JSON.stringify(layout));
  } catch (error) {
    logger.warn("failed to save panels layout to localStorage", { storageKey, error });
  }
}
