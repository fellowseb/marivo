import { useTranslation } from "react-i18next";
import Toolbar from "../../components/toolbar.component";
import { panelsDockToolbarGroup } from "../../components/side-panels.context";
import { useScriptPanels } from "./script-tab-toolbar.context";
import { useScriptTabToolbarContext } from "./script-tab-toolbar.context";
import { useScriptUndoRedo } from "../script/script-undo-redo.context";

/**
 * Script page toolbar: undo/redo, the panels dock-mode actions (left / right /
 * floating, #253) and — only in floating mode — icon-only per-panel show/hide
 * toggles. In docked mode the panels stay in the dock and collapse from their
 * own title bar instead.
 */
export function ScriptToolbar() {
  const { t } = useTranslation("script");
  const {
    showSearchPanel,
    setShowSearchPanel,
    showNavigatePanel,
    setShowNavigatePanel,
    showCharactersPanel,
    setShowCharactersPanel,
    showAnnotationsPanel,
    setShowAnnotationsPanel,
  } = useScriptTabToolbarContext();
  const { dockMode, setDockMode } = useScriptPanels();
  const { undo, getUndoItems, redo, getRedoItems } = useScriptUndoRedo();
  const handleUndo = () => undo(1);
  const undoDisabled = getUndoItems().length === 0;
  const handleRedo = () => redo(1);
  const redoDisabled = getRedoItems().length === 0;
  const floating = dockMode === "float";
  return (
    <Toolbar
      definition={{
        items: [
          {
            id: "script-undo",
            label: t("toolbar.undo"),
            icon: "undo",
            disabled: undoDisabled,
            onAction: handleUndo,
          },
          {
            id: "script-redo",
            label: t("toolbar.redo"),
            icon: "redo",
            disabled: redoDisabled,
            onAction: handleRedo,
          },
          panelsDockToolbarGroup({
            id: "script-panels-layout",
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
                  id: "script-annotations",
                  label: t("toolbar.annotations"),
                  icon: "info" as const,
                  disabled: false,
                  active: showAnnotationsPanel,
                  iconOnly: true,
                  onAction: () => {
                    setShowAnnotationsPanel((prev) => !prev);
                  },
                },
              ] as const)
            : []),
        ],
      }}
    />
  );
}
