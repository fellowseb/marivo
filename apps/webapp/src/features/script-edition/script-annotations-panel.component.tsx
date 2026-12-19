import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel, { type PanelDockProps } from "../../components/panel.component";
import { ToggleButton } from "../../components/toggle-button.component";
import styles from "./script-annotations-panel.module.css";

export interface AnnotationPanelItem {
  id: string;
  text: string;
  authorName: string;
  lineId: string;
  lineNumber: number;
}

export interface ScriptAnnotationsPanelProps extends PanelDockProps {
  /** total number of annotations in the script */
  count: number;
  /** "Show annotations" toggle: display all bubbles at once (persisted, default false) */
  showAll: boolean;
  onToggleShowAll: (v: boolean) => void;
  onPrevious: () => void;
  onNext: () => void;
  onClose?: () => void;
  /** issue 325: on narrow screens the annotations of the active lines are
   * listed here (there is no side space for bubbles); omit on desktop */
  items?: AnnotationPanelItem[];
  onSelectItem?: (lineId: string) => void;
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
        <Button
          icon="next"
          disabled={props.count === 0}
          onClick={props.onNext}
          title={t("annotations.next")}
        >
          {t("annotations.next")}
        </Button>
      </div>
      {props.items && props.items.length > 0 ? (
        <ul className={styles.itemList}>
          {props.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={styles.item}
                onClick={() => props.onSelectItem?.(item.lineId)}
              >
                <span className={styles.itemLine}>
                  {t("annotations.line", { number: item.lineNumber })}
                </span>
                <span className={styles.itemText}>{item.text}</span>
                <span className={styles.itemAuthor}>{item.authorName}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

export default ScriptAnnotationsPanel;
