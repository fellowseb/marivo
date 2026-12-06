import { useTranslation } from "react-i18next";
import Toolbar from "../../components/toolbar.component";
import { panelsDockToolbarGroup } from "../../components/side-panels.context";
import {
  useScriptPanels,
  useScriptTabToolbarContext,
} from "../script-edition/script-tab-toolbar.context.tsx";

/**
 * Import preview toolbar: the panels dock-mode actions (left / right /
 * floating, #253) and — only in floating mode — icon-only per-panel show/hide
 * toggles. In docked mode the panels stay in the dock and collapse from their
 * own title bar instead.
 */
export function ImportScriptPreviewToolbar() {
  const { t } = useTranslation("script");
  const {
    showSearchPanel,
    setShowSearchPanel,
    showNavigatePanel,
    setShowNavigatePanel,
    showCharactersPanel,
    setShowCharactersPanel,
    showImportSelectionPanel,
    setShowImportSelectionPanel,
  } = useScriptTabToolbarContext();
  const { dockMode, setDockMode } = useScriptPanels();
  const floating = dockMode === "float";

  return (
    <Toolbar
      definition={{
        items: [
          panelsDockToolbarGroup({
            id: "import-panels-layout",
            labels: {
              panelsLayout: t("toolbar.panelsLayout"),
              dockLeft: t("toolbar.dockLeft"),
              dockRight: t("toolbar.dockRight"),
              dockFloat: t("toolbar.dockFloat"),
            },
            dockMode,
            setDockMode,
          }),
          // per-panel show/hide only makes sense in floating mode, icon-only
          ...(floating
            ? ([
                {
                  id: "script-search",
                  label: t("toolbar.search"),
                  icon: "search" as const,
                  disabled: false,
                  active: showSearchPanel,
                  iconOnly: true,
                  onAction: () => {
                    setShowSearchPanel((prev) => !prev);
                  },
                },
                {
                  id: "script-navigate",
                  label: t("toolbar.navigate"),
                  icon: "navigate" as const,
                  disabled: false,
                  active: showNavigatePanel,
                  iconOnly: true,
                  onAction: () => {
                    setShowNavigatePanel((prev) => !prev);
                  },
                },
                {
                  id: "script-characters",
                  label: t("toolbar.characters"),
                  icon: "characterLine" as const,
                  disabled: false,
                  active: showCharactersPanel,
                  iconOnly: true,
                  onAction: () => {
                    setShowCharactersPanel((prev) => !prev);
                  },
                },
                {
                  id: "import-selection",
                  label: t("toolbar.importSelection"),
                  icon: "filter" as const,
                  disabled: false,
                  active: showImportSelectionPanel,
                  iconOnly: true,
                  onAction: () => {
                    setShowImportSelectionPanel((prev) => !prev);
                  },
                },
              ] as const)
            : []),
        ],
      }}
    />
  );
}
