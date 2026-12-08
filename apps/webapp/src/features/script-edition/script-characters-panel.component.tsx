import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel, { type PanelDockProps } from "../../components/panel.component";
import styles from "./script-characters-panel.module.css";

interface ScriptCharactersPanelProps extends PanelDockProps {
  characters: { [id: string]: string };
  onClose?: () => void;
}

function ScriptCharactersPanel(props: ScriptCharactersPanelProps) {
  const { t } = useTranslation("script");
  return (
    <Panel
      title={t("panels.characters")}
      icon="characterLine"
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
    >
      <div className={styles.content}>
        <ul className={styles.charactersContainer}>
          {Object.keys(props.characters).map((characterId) => {
            return (
              <li key={characterId}>
                <Button variant="discrete">{props.characters[characterId]}</Button>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

export default ScriptCharactersPanel;
