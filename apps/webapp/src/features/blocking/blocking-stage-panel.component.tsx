import { type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import styles from "./blocking-stage-panel.module.css";

interface BlockingStagePanelProps {
  /** opens the stage floorplan library dialog (#307); hidden when not provided */
  onOpenFloorplanLibrary?: () => void;
  /** opens the floorplan editor modal (#308); hidden when not provided */
  onOpenFloorplanEdit?: () => void;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/** Floorplan panel: actions on the stage floorplan — change it from the library (#307), edit it (#308). */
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
      <div className={styles.actions}>
        {props.onOpenFloorplanLibrary ? (
          <Button title={t("panels.changeFloorplan")} onClick={props.onOpenFloorplanLibrary}>
            {t("panels.changeFloorplan")}
          </Button>
        ) : null}
        {props.onOpenFloorplanEdit ? (
          <Button title={t("panels.editFloorplan")} onClick={props.onOpenFloorplanEdit}>
            {t("panels.editFloorplan")}
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}

export default BlockingStagePanel;
