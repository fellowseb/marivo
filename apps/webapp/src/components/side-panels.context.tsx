import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from "react";
import {
  defaultPanelsLayout,
  loadPanelsLayout,
  savePanelsLayout,
  type PanelPosition,
  type PanelsDockMode,
  type PanelsLayout,
  type PanelsLayoutDefaults,
} from "./panels-layout.lib";
import type { ToolbarExclusiveGroupDefinition } from "./toolbar.component";

export interface SidePanelsContextValue {
  /** where the panels dock sits: left/right of the workspace, or floating over it */
  dockMode: PanelsDockMode;
  setDockMode: (mode: PanelsDockMode) => void;
  /** docked modes: every panel is visible in the dock; float mode: per-panel visibility */
  isPanelVisible: (id: string) => boolean;
  /** only meaningful in float mode; the floating visibility is persisted per-mode,
      so switching to a docked mode and back never loses it */
  setPanelVisible: (id: string, visible: boolean) => void;
  togglePanelVisible: (id: string) => void;
  /** collapsed state in docked mode (the header toggles it) */
  isPanelCollapsed: (id: string) => boolean;
  togglePanelCollapsed: (id: string) => void;
  /** per-panel position in floating mode (px, relative to the workspace overlay) */
  getPanelPosition: (id: string) => PanelPosition | undefined;
  setPanelPosition: (id: string, pos: PanelPosition) => void;
  /** issue 325: phone sheet mode — the single expanded panel (accordion),
      persisted to localStorage; null = all panels collapsed to headers */
  activePanel: string | null;
  setActivePanel: (id: string | null) => void;
}

interface SidePanelsProviderProps extends PropsWithChildren {
  /** localStorage key of this page's persisted panels layout */
  storageKey: string;
  panelIds: readonly string[];
  defaults?: PanelsLayoutDefaults;
}

export interface SidePanelsApi {
  Provider: (props: SidePanelsProviderProps) => ReactElement;
  useSidePanels: () => SidePanelsContextValue;
}

const defaultContextValue: SidePanelsContextValue = {
  dockMode: "right",
  setDockMode: () => {},
  isPanelVisible: () => true,
  setPanelVisible: () => {},
  togglePanelVisible: () => {},
  isPanelCollapsed: () => false,
  togglePanelCollapsed: () => {},
  getPanelPosition: () => undefined,
  setPanelPosition: () => {},
  activePanel: null,
  setActivePanel: () => {},
};

/**
 * Create an independent side-panels context (provider + hook). Each page
 * using side panels creates its own instance with its own storage key (#253):
 * a page can nest several of them (e.g. the play page nests the Script and
 * Blocking providers), so every consumer must use its own page's hook —
 * never a shared one, which would resolve to the innermost provider.
 */
export function createSidePanels(): SidePanelsApi {
  const SidePanelsContext = createContext<SidePanelsContextValue>(defaultContextValue);

  function Provider(props: SidePanelsProviderProps) {
    // the whole panels layout (dock mode, per-mode visibility, collapsed
    // state, float positions) is persisted to localStorage (#253)
    const [layout, setLayout] = useState<PanelsLayout>(() =>
      loadPanelsLayout(props.storageKey, props.panelIds, props.defaults),
    );

    useEffect(() => {
      savePanelsLayout(props.storageKey, layout);
    }, [props.storageKey, layout]);

    const value = useMemo<SidePanelsContextValue>(() => {
      const docked = layout.dockMode !== "float";
      return {
        dockMode: layout.dockMode,
        setDockMode: (dockMode) => setLayout((prev) => ({ ...prev, dockMode })),
        isPanelVisible: (id) => (docked ? true : (layout.floatVisible[id] ?? true)),
        setPanelVisible: (id, visible) =>
          setLayout((prev) => ({
            ...prev,
            floatVisible: { ...prev.floatVisible, [id]: visible },
          })),
        togglePanelVisible: (id) =>
          setLayout((prev) => ({
            ...prev,
            floatVisible: { ...prev.floatVisible, [id]: !(prev.floatVisible[id] ?? true) },
          })),
        isPanelCollapsed: (id) => layout.collapsed[id] ?? false,
        togglePanelCollapsed: (id) =>
          setLayout((prev) => ({
            ...prev,
            collapsed: { ...prev.collapsed, [id]: !(prev.collapsed[id] ?? false) },
          })),
        getPanelPosition: (id) => layout.positions[id],
        setPanelPosition: (id, pos) =>
          setLayout((prev) => ({ ...prev, positions: { ...prev.positions, [id]: pos } })),
        activePanel: layout.activePanel,
        setActivePanel: (id) => setLayout((prev) => ({ ...prev, activePanel: id })),
      };
    }, [layout]);

    return <SidePanelsContext.Provider value={value}>{props.children}</SidePanelsContext.Provider>;
  }

  function useSidePanels() {
    return useContext(SidePanelsContext);
  }

  return { Provider, useSidePanels };
}

/** resolve a Dispatch<SetStateAction<boolean>>-style value against the current one */
export function resolvePanelVisible(
  v: boolean | ((prev: boolean) => boolean),
  current: boolean,
): boolean {
  return typeof v === "function" ? v(current) : v;
}

export interface PanelsDockToolbarLabels {
  panelsLayout: string;
  dockLeft: string;
  dockRight: string;
  dockFloat: string;
}

/**
 * The "Panels layout" exclusive toolbar group (dock left / right / float),
 * shared by every page with side panels.
 */
export function panelsDockToolbarGroup(def: {
  id: string;
  labels: PanelsDockToolbarLabels;
  dockMode: PanelsDockMode;
  setDockMode: (mode: PanelsDockMode) => void;
}): ToolbarExclusiveGroupDefinition {
  return {
    type: "exclusive-group",
    id: def.id,
    label: def.labels.panelsLayout,
    activeId: def.dockMode,
    options: [
      {
        id: "left",
        label: def.labels.dockLeft,
        icon: "layoutLeft",
        onAction: () => def.setDockMode("left"),
      },
      {
        id: "right",
        label: def.labels.dockRight,
        icon: "layoutRight",
        onAction: () => def.setDockMode("right"),
      },
      {
        id: "float",
        label: def.labels.dockFloat,
        icon: "layoutFloat",
        onAction: () => def.setDockMode("float"),
      },
    ],
  };
}

/** default cascade position for a floating panel without a persisted one */
export function defaultFloatPosition(index: number): PanelPosition {
  return { x: 16 + index * 28, y: 16 + index * 28 };
}

export { defaultPanelsLayout };
