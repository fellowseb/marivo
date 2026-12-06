import { type Ref } from "react";
import { useTranslation } from "react-i18next";
import Panel from "../../components/panel.component";
import Select, { type SelectItem } from "../../components/select.component";
import styles from "./blocking-navigate-panel.module.css";

interface BlockingNavigatePanelProps {
  outline: { lineId: string; heading: string; headingLevel: number }[];
  /** select a heading: scroll the script view to it AND seek the playhead */
  onSelect: (lineId: string) => void;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * Navigate panel of the Blocking page (#251): same outline as the Script
 * page's Navigate panel, but selecting a heading drives the blocking script
 * view (left column) and the playhead instead of the window scroll.
 */
function BlockingNavigatePanel(props: BlockingNavigatePanelProps) {
  const { t } = useTranslation("blocking");
  const outlineItems: SelectItem[] = props.outline.map(
    ({ heading, headingLevel, lineId }, idx, arr) => {
      let treeStruct = headingLevel === 0 ? "" : idx === arr.length - 1 ? "└" : "├";
      if (headingLevel !== 0) {
        treeStruct = treeStruct.concat(...new Array(headingLevel).fill("─"));
        treeStruct += " ";
      }
      return { id: lineId, label: heading, prefix: treeStruct };
    },
  );
  return (
    <Panel
      title={t("panels.navigate")}
      icon="navigate"
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
      collapseLabel={t("panels.collapsePanel")}
      expandLabel={t("panels.expandPanel")}
    >
      <div className={styles.content}>
        <div className={styles.section}>
          <div className={styles.sectionTitle}>{t("navigate.outline")}</div>
          <Select rows={6} items={outlineItems} onSelect={props.onSelect} />
        </div>
      </div>
    </Panel>
  );
}

export default BlockingNavigatePanel;
