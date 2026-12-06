import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
} from "react";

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
  showNavigatePanel: false,
  setShowNavigatePanel: () => {},
});

export function BlockingTabToolbarContextProvider(props: PropsWithChildren) {
  const [undoRedo, setUndoRedo] = useState<BlockingUndoRedo>(noopUndoRedo);
  const [showPlaybackPanel, setShowPlaybackPanel] = useState(true);
  const [showStageDirectionsPanel, setShowStageDirectionsPanel] = useState(true);
  const [showViewerPanel, setShowViewerPanel] = useState(true);
  const [showCuesPanel, setShowCuesPanel] = useState(true);
  const [showNavigatePanel, setShowNavigatePanel] = useState(false);
  return (
    <BlockingTabToolbarContext.Provider
      value={{
        undoRedo,
        setUndoRedo,
        showPlaybackPanel,
        setShowPlaybackPanel,
        showStageDirectionsPanel,
        setShowStageDirectionsPanel,
        showViewerPanel,
        setShowViewerPanel,
        showCuesPanel,
        setShowCuesPanel,
        showNavigatePanel,
        setShowNavigatePanel,
      }}
    >
      {props.children}
    </BlockingTabToolbarContext.Provider>
  );
}

export function useBlockingTabToolbar() {
  return useContext(BlockingTabToolbarContext);
}
