import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import Select, { type SelectItem } from "../../components/select.component";
import styles from "./script-navigate-panel.module.css";

interface ScriptNavigatePanelProps {
  outline: { lineId: string; heading: string; headingLevel: number }[];
  onClose?: () => void;
}

function ScriptNavigatePanel(props: ScriptNavigatePanelProps) {
  const { t } = useTranslation("script");
  const handleSelect = (lineId: string) => {
    const elem = document.getElementById(`script-line-${lineId}`);
    if (!elem) {
      return;
    }
    window.scrollBy({
      top: elem.offsetTop - window.pageYOffset,
      left: 0,
      behavior: "instant",
    });
  };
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
    <Panel title={t("panels.navigate")} icon="navigate" onClose={props.onClose}>
      <div className={styles.content}>
        <div className={styles.section}>
          <div className={styles.sectionTitle}>Outline</div>
          <Select
            className={styles.outlineContainer}
            items={outlineItems}
            onSelect={handleSelect}
          />
        </div>
        <div className={styles.section}>
          <div className={styles.sectionTitle}>Review shared drafts: 1</div>
          <div className={styles.searchControls}>
            <Button disabled={true}>▲</Button>
            <Button disabled={true}>▼</Button>
          </div>
        </div>
      </div>
    </Panel>
  );
}

export default ScriptNavigatePanel;
