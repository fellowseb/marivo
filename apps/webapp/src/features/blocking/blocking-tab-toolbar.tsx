import { useTranslation } from "react-i18next";
import Toolbar from "../../components/toolbar.component";
import { useBlockingTabToolbar } from "./blocking-tab-toolbar.context";

/**
 * Blocking page toolbar: global undo/redo (registered by the tab from the
 * stage-plan controller) + panel toggles (Playback, Stage directions,
 * Viewer).
 */
export function BlockingToolbar() {
  const { t } = useTranslation("blocking");
  const {
    undoRedo,
    setShowPlaybackPanel,
    setShowStageDirectionsPanel,
    setShowViewerPanel,
    setShowCuesPanel,
    setShowNavigatePanel,
  } = useBlockingTabToolbar();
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
            id: "blocking-playback",
            label: t("toolbar.playback"),
            icon: "voiceRecording",
            disabled: false,
            onAction: () => setShowPlaybackPanel((prev) => !prev),
          },
          {
            id: "blocking-stage-directions",
            label: t("toolbar.stageDirections"),
            icon: "staging",
            disabled: false,
            onAction: () => setShowStageDirectionsPanel((prev) => !prev),
          },
          {
            id: "blocking-viewer",
            label: t("toolbar.viewer"),
            icon: "web",
            disabled: false,
            onAction: () => setShowViewerPanel((prev) => !prev),
          },
          {
            id: "blocking-cues",
            label: t("toolbar.cues"),
            icon: "planning",
            disabled: false,
            onAction: () => setShowCuesPanel((prev) => !prev),
          },
          {
            id: "blocking-navigate",
            label: t("toolbar.navigate"),
            icon: "navigate",
            disabled: false,
            onAction: () => setShowNavigatePanel((prev) => !prev),
          },
        ],
      }}
    />
  );
}
