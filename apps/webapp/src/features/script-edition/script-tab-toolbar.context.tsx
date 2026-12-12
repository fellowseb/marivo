import {
  createContext,
  useContext,
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
} from "react";
import { createSidePanels, resolvePanelVisible } from "../../components/side-panels.context";

/**
 * The Script page's own side-panels context (#253). The play page nests the
 * Script and Blocking providers, so Script consumers must use this hook —
 * never a shared one, which would resolve to the innermost provider.
 */
export const scriptPanels = createSidePanels();
export const useScriptPanels = scriptPanels.useSidePanels;

/** Panels of the Script page (and of the import preview steps) (#253). */
export const SCRIPT_PANEL_IDS = [
  "search",
  "navigate",
  "characters",
  "annotations",
  "importSelection",
] as const;

export type ScriptPanelId = (typeof SCRIPT_PANEL_IDS)[number];

export const SCRIPT_PANELS_LAYOUT_STORAGE_KEY = "marivo:script-panels-layout";

interface ScriptTabToolbarContext {
  showSearchPanel: boolean;
  setShowSearchPanel: Dispatch<SetStateAction<boolean>>;
  showNavigatePanel: boolean;
  setShowNavigatePanel: Dispatch<SetStateAction<boolean>>;
  showCharactersPanel: boolean;
  setShowCharactersPanel: Dispatch<SetStateAction<boolean>>;
  showAnnotationsPanel: boolean;
  setShowAnnotationsPanel: Dispatch<SetStateAction<boolean>>;
  showImportSelectionPanel: boolean;
  setShowImportSelectionPanel: Dispatch<SetStateAction<boolean>>;
}

const ScriptTabToolbarContext = createContext<ScriptTabToolbarContext>({
  showSearchPanel: false,
  setShowSearchPanel: () => {},
  showNavigatePanel: false,
  setShowNavigatePanel: () => {},
  showCharactersPanel: false,
  setShowCharactersPanel: () => {},
  showAnnotationsPanel: false,
  setShowAnnotationsPanel: () => {},
  showImportSelectionPanel: false,
  setShowImportSelectionPanel: () => {},
});

export function ScriptTabToolbarContextProvider(props: PropsWithChildren) {
  // the panels layout (dock left/right/float, per-mode visibility, collapsed
  // state, float positions) is shared and persisted to localStorage (#253).
  // Default: floating mode with every panel hidden, matching the historical
  // behavior of the Script page where panels are opt-in from the toolbar.
  return (
    <scriptPanels.Provider
      storageKey={SCRIPT_PANELS_LAYOUT_STORAGE_KEY}
      panelIds={SCRIPT_PANEL_IDS}
      defaults={{ dockMode: "float", floatVisible: false }}
    >
      <ScriptTabToolbarContextInner>{props.children}</ScriptTabToolbarContextInner>
    </scriptPanels.Provider>
  );
}

function ScriptTabToolbarContextInner(props: PropsWithChildren) {
  const panels = scriptPanels.useSidePanels();
  const bindPanel = (id: ScriptPanelId) => ({
    visible: panels.isPanelVisible(id),
    setVisible: (v: SetStateAction<boolean>) =>
      panels.setPanelVisible(id, resolvePanelVisible(v, panels.isPanelVisible(id))),
  });
  const search = bindPanel("search");
  const navigate = bindPanel("navigate");
  const characters = bindPanel("characters");
  const annotations = bindPanel("annotations");
  const importSelection = bindPanel("importSelection");
  return (
    <ScriptTabToolbarContext.Provider
      value={{
        showSearchPanel: search.visible,
        setShowSearchPanel: search.setVisible,
        showNavigatePanel: navigate.visible,
        setShowNavigatePanel: navigate.setVisible,
        showCharactersPanel: characters.visible,
        setShowCharactersPanel: characters.setVisible,
        showAnnotationsPanel: annotations.visible,
        setShowAnnotationsPanel: annotations.setVisible,
        showImportSelectionPanel: importSelection.visible,
        setShowImportSelectionPanel: importSelection.setVisible,
      }}
    >
      {props.children}
    </ScriptTabToolbarContext.Provider>
  );
}

export function useScriptTabToolbarContext() {
  return useContext(ScriptTabToolbarContext);
}
