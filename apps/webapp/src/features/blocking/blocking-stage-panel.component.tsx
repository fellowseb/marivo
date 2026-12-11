import { type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";

interface BlockingStagePanelProps {
  /** opens the stage floorplan library dialog (#307); hidden when not provided */
  onOpenFloorplanLibrary?: () => void;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/** Stage panel: actions on the stage itself — currently changing the floorplan (#307). */
export function BlockingStagePanel(props: BlockingStagePanelProps) {
  const { t } = useTranslation("blocking");
  return (
    <Panel
      title={t("panels.stage")}
      icon="layerSingle"
      closeLabel={t("panels.closePanel")}
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
      collapseLabel={t("panels.collapsePanel")}
      expandLabel={t("panels.expandPanel")}
    >
      {props.onOpenFloorplanLibrary ? (
        <Button
          icon="layoutRight"
          title={t("panels.changeFloorplan")}
          onClick={props.onOpenFloorplanLibrary}
        >
          {t("panels.changeFloorplan")}
        </Button>
      ) : null}
    </Panel>
  );
}

export default BlockingStagePanel;
