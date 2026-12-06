import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
} from "react";
import {
  loadPanelsLayout,
  savePanelsLayout,
  type BlockingPanelId,
  type PanelPosition,
  type PanelsDockMode,
  type PanelsLayout,
} from "./blocking-panels-layout.lib";

export interface BlockingUndoRedo {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface BlockingTabToolbarContextValue {
  /** registered by the Blocking tab: global undo/redo for the stage plan */
  undoRedo: BlockingUndoRedo;
  setUndoRedo: Dispatch<SetStateAction<BlockingUndoRedo>>;
  showPlaybackPanel: boolean;
  setShowPlaybackPanel: Dispatch<SetStateAction<boolean>>;
  showStageDirectionsPanel: boolean;
  setShowStageDirectionsPanel: Dispatch<SetStateAction<boolean>>;
  showViewerPanel: boolean;
  setShowViewerPanel: Dispatch<SetStateAction<boolean>>;
  showCuesPanel: boolean;
  setShowCuesPanel: Dispatch<SetStateAction<boolean>>;
  showNavigatePanel: boolean;
  setShowNavigatePanel: Dispatch<SetStateAction<boolean>>;
  /** dock mode of the side panels: left/right of the workspace, or floating over it (#253) */
  dockMode: PanelsDockMode;
  setDockMode: (mode: PanelsDockMode) => void;
  /** per-panel collapsed state (docked mode: the cross collapses instead of closing) */
  isPanelCollapsed: (id: BlockingPanelId) => boolean;
  togglePanelCollapsed: (id: BlockingPanelId) => void;
  /** per-panel position in floating mode (px, relative to the workspace overlay) */
  getPanelPosition: (id: BlockingPanelId) => PanelPosition | undefined;
  setPanelPosition: (id: BlockingPanelId, pos: PanelPosition) => void;
}

const noopUndoRedo: BlockingUndoRedo = {
  undo: () => {},
  redo: () => {},
  canUndo: false,
  canRedo: false,
};

const BlockingTabToolbarContext = createContext<BlockingTabToolbarContextValue>({
  undoRedo: noopUndoRedo,
  setUndoRedo: () => {},
  showPlaybackPanel: true,
  setShowPlaybackPanel: () => {},
  showStageDirectionsPanel: true,
  setShowStageDirectionsPanel: () => {},
  showViewerPanel: true,
  setShowViewerPanel: () => {},
  showCuesPanel: true,
  setShowCuesPanel: () => {},
  showNavigatePanel: true,
  setShowNavigatePanel: () => {},
  dockMode: "right",
  setDockMode: () => {},
  isPanelCollapsed: () => false,
  togglePanelCollapsed: () => {},
  getPanelPosition: () => undefined,
  setPanelPosition: () => {},
});

export function BlockingTabToolbarContextProvider(props: PropsWithChildren) {
  // the whole panels layout (visibility, dock mode, collapsed, float positions)
  // is persisted to localStorage (#253)
  const [layout, setLayout] = useState<PanelsLayout>(() => loadPanelsLayout());
  const [undoRedo, setUndoRedo] = useState<BlockingUndoRedo>(noopUndoRedo);

  useEffect(() => {
    savePanelsLayout(layout);
  }, [layout]);

  const setPanelVisible = (id: BlockingPanelId, visible: boolean) =>
    setLayout((prev) => ({ ...prev, visible: { ...prev.visible, [id]: visible } }));
  const togglePanelCollapsed = (id: BlockingPanelId) =>
    setLayout((prev) => ({
      ...prev,
      collapsed: { ...prev.collapsed, [id]: !prev.collapsed[id] },
    }));
  const setDockMode = (dockMode: PanelsDockMode) =>
    setLayout((prev) => ({
      ...prev,
      dockMode,
      // docking re-shows every panel: panels hidden in floating mode come
      // back in the dock (in the dock there are no per-panel hide actions)
      visible:
        dockMode === "float"
          ? prev.visible
          : (Object.fromEntries(
              Object.keys(prev.visible).map((id) => [id, true]),
            ) as PanelsLayout["visible"]),
    }));
  const setPanelPosition = (id: BlockingPanelId, pos: PanelPosition) =>
    setLayout((prev) => ({ ...prev, positions: { ...prev.positions, [id]: pos } }));

  return (
    <BlockingTabToolbarContext.Provider
      value={{
        undoRedo,
        setUndoRedo,
        showPlaybackPanel: layout.visible.playback,
        setShowPlaybackPanel: (v) =>
          setPanelVisible("playback", typeof v === "function" ? v(layout.visible.playback) : v),
        showStageDirectionsPanel: layout.visible.stageDirections,
        setShowStageDirectionsPanel: (v) =>
          setPanelVisible(
            "stageDirections",
            typeof v === "function" ? v(layout.visible.stageDirections) : v,
          ),
        showViewerPanel: layout.visible.viewer,
        setShowViewerPanel: (v) =>
          setPanelVisible("viewer", typeof v === "function" ? v(layout.visible.viewer) : v),
        showCuesPanel: layout.visible.cues,
        setShowCuesPanel: (v) =>
          setPanelVisible("cues", typeof v === "function" ? v(layout.visible.cues) : v),
        showNavigatePanel: layout.visible.navigate,
        setShowNavigatePanel: (v) =>
          setPanelVisible("navigate", typeof v === "function" ? v(layout.visible.navigate) : v),
        dockMode: layout.dockMode,
        setDockMode,
        isPanelCollapsed: (id) => layout.collapsed[id],
        togglePanelCollapsed,
        getPanelPosition: (id) => layout.positions[id],
        setPanelPosition,
      }}
    >
      {props.children}
    </BlockingTabToolbarContext.Provider>
  );
}

export function useBlockingTabToolbar() {
  return useContext(BlockingTabToolbarContext);
}
