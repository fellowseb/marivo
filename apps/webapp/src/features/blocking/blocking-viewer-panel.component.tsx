import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";

interface BlockingViewerPanelProps {
  snapEnabled: boolean;
  onToggleSnap: () => void;
  onClose?: () => void;
}

/** Viewer panel: view options for the stage — currently the snap-to-grid toggle. */
export function BlockingViewerPanel(props: BlockingViewerPanelProps) {
  const { t } = useTranslation("blocking");
  return (
    <Panel title={t("panels.viewer")} icon="web" onClose={props.onClose}>
      <Button
        icon={props.snapEnabled ? "accept" : "close"}
        ariaLabel={t("stage.snap")}
        onClick={props.onToggleSnap}
      >
        {t("panels.snapToGrid")}: {props.snapEnabled ? t("panels.on") : t("panels.off")}
      </Button>
    </Panel>
  );
}

export default BlockingViewerPanel;
