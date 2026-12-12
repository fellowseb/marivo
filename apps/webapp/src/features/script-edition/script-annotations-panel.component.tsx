import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel, { type PanelDockProps } from "../../components/panel.component";
import { ToggleButton } from "../../components/toggle-button.component";
import styles from "./script-annotations-panel.module.css";

export interface ScriptAnnotationsPanelProps extends PanelDockProps {
  /** total number of annotations in the script */
  count: number;
  /** "Show annotations" toggle: display all bubbles at once (persisted, default false) */
  showAll: boolean;
  onToggleShowAll: (v: boolean) => void;
  onPrevious: () => void;
  onNext: () => void;
  /** index (in script order) of the annotation the Previous/Next cursor is on, -1 = none */
  currentIndex: number;
  onClose?: () => void;
}

/** Annotations side panel (#310): show-all toggle + Previous/Next navigation. */
export function ScriptAnnotationsPanel(props: ScriptAnnotationsPanelProps) {
  const { t } = useTranslation("script");
  return (
    <Panel
      title={t("panels.annotations")}
      icon="info"
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
    >
      <ToggleButton
        label={t("annotations.showAll")}
        value={props.showAll}
        onToggle={props.onToggleShowAll}
      />
      <div className={styles.navRow}>
        <Button
          icon="previous"
          disabled={props.count === 0}
          onClick={props.onPrevious}
          title={t("annotations.previous")}
        >
          {t("annotations.previous")}
        </Button>
        <span className={styles.count}>
          {props.count === 0
            ? t("annotations.none")
            : t("annotations.position", { current: props.currentIndex + 1, total: props.count })}
        </span>
        <Button
          icon="next"
          disabled={props.count === 0}
          onClick={props.onNext}
          title={t("annotations.next")}
        >
          {t("annotations.next")}
        </Button>
      </div>
    </Panel>
  );
}

export default ScriptAnnotationsPanel;
