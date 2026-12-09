import { type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import { ToggleButton } from "../../components/toggle-button.component";

interface BlockingViewerPanelProps {
  snapEnabled: boolean;
  onToggleSnap: () => void;
  /** opens the stage floorplan library dialog (#307); hidden when not provided */
  onOpenFloorplanLibrary?: () => void;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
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
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
      collapseLabel={t("panels.collapsePanel")}
      expandLabel={t("panels.expandPanel")}
    >
      <ToggleButton
        label={t("panels.snapToGrid")}
        value={props.snapEnabled}
        onToggle={(v) => {
          if (v !== props.snapEnabled) props.onToggleSnap();
        }}
      />
      {props.onOpenFloorplanLibrary ? (
        <Button
          icon="layoutRight"
          size="small"
          ariaLabel={t("panels.changeFloorplan")}
          title={t("panels.changeFloorplan")}
          onClick={props.onOpenFloorplanLibrary}
        />
      ) : null}
    </Panel>
  );
}

export default BlockingViewerPanel;
