import { useTranslation } from "react-i18next";
import Toolbar from "../../components/toolbar.component";
import { useBlockingTabToolbar } from "./blocking-tab-toolbar.context";

/**
 * Blocking page toolbar: global undo/redo (registered by the tab from the
 * stage-plan controller), the panels dock-mode actions (left / right /
 * floating, #253) and — only in floating mode — icon-only per-panel
 * show/hide toggles. In docked mode the panels stay in the dock and are
 * collapsed/expanded from their own title bar instead.
 */
export function BlockingToolbar() {
  const { t } = useTranslation("blocking");
  const {
    undoRedo,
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
    dockMode,
    setDockMode,
  } = useBlockingTabToolbar();
  const floating = dockMode === "float";
  return (
    <Toolbar
      definition={{
        items: [
          {
            id: "blocking-undo",
            label: t("toolbar.undo"),
            icon: "undo",
            disabled: !undoRedo.canUndo,
            onAction: undoRedo.undo,
          },
          {
            id: "blocking-redo",
            label: t("toolbar.redo"),
            icon: "redo",
            disabled: !undoRedo.canRedo,
            onAction: undoRedo.redo,
          },
          {
            id: "blocking-dock-left",
            label: t("toolbar.dockLeft"),
            icon: "layoutLeft",
            disabled: false,
            active: dockMode === "left",
            iconOnly: true,
            group: "panels-layout",
            groupLabel: t("toolbar.panelsLayout"),
            onAction: () => setDockMode("left"),
          },
          {
            id: "blocking-dock-right",
            label: t("toolbar.dockRight"),
            icon: "layoutRight",
            disabled: false,
            active: dockMode === "right",
            iconOnly: true,
            group: "panels-layout",
            onAction: () => setDockMode("right"),
          },
          {
            id: "blocking-dock-float",
            label: t("toolbar.dockFloat"),
            icon: "layoutFloat",
            disabled: false,
            active: dockMode === "float",
            iconOnly: true,
            group: "panels-layout",
            onAction: () => setDockMode("float"),
          },
          // per-panel show/hide only makes sense in floating mode, icon-only
          ...(floating
            ? ([
                {
                  id: "blocking-playback",
                  label: t("toolbar.playback"),
                  icon: "voiceRecording" as const,
                  disabled: false,
                  active: showPlaybackPanel,
                  iconOnly: true,
                  onAction: () => setShowPlaybackPanel((prev) => !prev),
                },
                {
                  id: "blocking-navigate",
                  label: t("toolbar.navigate"),
                  icon: "navigate" as const,
                  disabled: false,
                  active: showNavigatePanel,
                  iconOnly: true,
                  onAction: () => setShowNavigatePanel((prev) => !prev),
                },
                {
                  id: "blocking-stage-directions",
                  label: t("toolbar.stageDirections"),
                  icon: "staging" as const,
                  disabled: false,
                  active: showStageDirectionsPanel,
                  iconOnly: true,
                  onAction: () => setShowStageDirectionsPanel((prev) => !prev),
                },
                {
                  id: "blocking-viewer",
                  label: t("toolbar.viewer"),
                  icon: "web" as const,
                  disabled: false,
                  active: showViewerPanel,
                  iconOnly: true,
                  onAction: () => setShowViewerPanel((prev) => !prev),
                },
                {
                  id: "blocking-cues",
                  label: t("toolbar.cues"),
                  icon: "planning" as const,
                  disabled: false,
                  active: showCuesPanel,
                  iconOnly: true,
                  onAction: () => setShowCuesPanel((prev) => !prev),
                },
              ] as const)
            : []),
        ],
      }}
    />
  );
}
