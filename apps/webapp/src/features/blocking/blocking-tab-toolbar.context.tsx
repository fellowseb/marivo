import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
} from "react";
import { createSidePanels, resolvePanelVisible } from "../../components/side-panels.context";

/**
 * The Blocking page's own side-panels context (#253). The play page nests the
 * Script and Blocking providers; this innermost one is what Blocking
 * consumers get, so they must use this hook.
 */
export const blockingPanels = createSidePanels();
export const useBlockingPanels = blockingPanels.useSidePanels;
import type { BlockingPanelId } from "./blocking-panels-layout.lib";
import { BLOCKING_PANEL_IDS, PANELS_LAYOUT_STORAGE_KEY } from "./blocking-panels-layout.lib";
import type { PanelPosition, PanelsDockMode } from "../../components/panels-layout.lib";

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
  showStagePanel: boolean;
  setShowStagePanel: Dispatch<SetStateAction<boolean>>;
  showCuesPanel: boolean;
  setShowCuesPanel: Dispatch<SetStateAction<boolean>>;
  showNavigatePanel: boolean;
  setShowNavigatePanel: Dispatch<SetStateAction<boolean>>;
  /** dock mode of the side panels: left/right of the workspace, or floating over it (#253) */
  dockMode: PanelsDockMode;
  setDockMode: (mode: PanelsDockMode) => void;
  /** per-panel collapsed state (docked mode: the header toggles collapse) */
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
  showStagePanel: true,
  setShowStagePanel: () => {},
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
  // the whole panels layout (dock mode, per-mode visibility, collapsed state,
  // float positions) lives in the shared side-panels provider, persisted to
  // localStorage (#253)
  return (
    <blockingPanels.Provider storageKey={PANELS_LAYOUT_STORAGE_KEY} panelIds={BLOCKING_PANEL_IDS}>
      <BlockingTabToolbarContextInner>{props.children}</BlockingTabToolbarContextInner>
    </blockingPanels.Provider>
  );
}

function BlockingTabToolbarContextInner(props: PropsWithChildren) {
  const panels = blockingPanels.useSidePanels();
  const [undoRedo, setUndoRedo] = useState<BlockingUndoRedo>(noopUndoRedo);

  const bindPanel = (id: BlockingPanelId) => ({
    visible: panels.isPanelVisible(id),
    setVisible: (v: SetStateAction<boolean>) =>
      panels.setPanelVisible(id, resolvePanelVisible(v, panels.isPanelVisible(id))),
  });
  const playback = bindPanel("playback");
  const stageDirections = bindPanel("stageDirections");
  const viewer = bindPanel("viewer");
  const stage = bindPanel("stage");
  const cues = bindPanel("cues");
  const navigate = bindPanel("navigate");

  return (
    <BlockingTabToolbarContext.Provider
      value={{
        undoRedo,
        setUndoRedo,
        showPlaybackPanel: playback.visible,
        setShowPlaybackPanel: playback.setVisible,
        showStageDirectionsPanel: stageDirections.visible,
        setShowStageDirectionsPanel: stageDirections.setVisible,
        showViewerPanel: viewer.visible,
        setShowViewerPanel: viewer.setVisible,
        showStagePanel: stage.visible,
        setShowStagePanel: stage.setVisible,
        showCuesPanel: cues.visible,
        setShowCuesPanel: cues.setVisible,
        showNavigatePanel: navigate.visible,
        setShowNavigatePanel: navigate.setVisible,
        dockMode: panels.dockMode,
        setDockMode: panels.setDockMode,
        isPanelCollapsed: panels.isPanelCollapsed,
        togglePanelCollapsed: panels.togglePanelCollapsed,
        getPanelPosition: panels.getPanelPosition,
        setPanelPosition: panels.setPanelPosition,
      }}
    >
      {props.children}
    </BlockingTabToolbarContext.Provider>
  );
}

export function useBlockingTabToolbar() {
  return useContext(BlockingTabToolbarContext);
}
