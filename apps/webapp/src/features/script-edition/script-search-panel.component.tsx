import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import CollapsibleSection from "../../components/collapsible-section.component";
import Panel, { type PanelDockProps } from "../../components/panel.component";
import styles from "./script-search-panel.module.css";

interface ScriptSearchPanelProps extends PanelDockProps {
  onClose?: () => void;
}

function ScriptSearchPanel(props: ScriptSearchPanelProps) {
  const { t } = useTranslation("script");
  return (
    <Panel
      title={t("panels.search")}
      icon="search"
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
    >
      <div className={styles.searchRow}>
        <input type="search" placeholder="Text..." />
      </div>
      <CollapsibleSection Header={"▼ Options"}>
        <div className={styles.options}>
          <div className={styles.searchRow}>
            <input type="checkbox" />
            <label>search in shared drafts</label>
          </div>
          <div className={styles.searchRow}>
            <input type="checkbox" />
            <label>search in previous versions</label>
          </div>
          <div className={styles.searchRow}>
            <input type="checkbox" />
            <label>search in comments</label>
          </div>
        </div>
      </CollapsibleSection>
      <div className={styles.searchControls}>
        <Button disabled={true}>▲</Button>
        <Button disabled={true}>▼</Button>
      </div>
    </Panel>
  );
}

export default ScriptSearchPanel;
