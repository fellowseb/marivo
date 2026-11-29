import { useTranslation } from "react-i18next";
import Panel from "../../components/panel.component";
import { ToggleButton } from "../../components/toggle-button.component";

interface BlockingViewerPanelProps {
  snapEnabled: boolean;
  onToggleSnap: () => void;
  onClose?: () => void;
}

/** Viewer panel: view options for the stage — currently the snap-to-grid toggle. */
export function BlockingViewerPanel(props: BlockingViewerPanelProps) {
  const { t } = useTranslation("blocking");
  return (
    <Panel
      title={t("panels.viewer")}
      icon="web"
      closeLabel={t("panels.closePanel")}
      onClose={props.onClose}
    >
      <ToggleButton
        label={t("panels.snapToGrid")}
        value={props.snapEnabled}
        onToggle={(v) => {
          if (v !== props.snapEnabled) props.onToggleSnap();
        }}
      />
    </Panel>
  );
}

export default BlockingViewerPanel;
