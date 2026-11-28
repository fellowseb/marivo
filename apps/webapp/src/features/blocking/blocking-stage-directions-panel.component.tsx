import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import Tabs from "../../components/tabs.component";
import { findElement, missingCharacters, type ScriptCharacter } from "./stage-state.lib";
import type { StageElement, StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-directions-panel.module.css";

interface BlockingStageDirectionsPanelProps {
  state: StagePlanState;
  characters: ScriptCharacter[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAddCharacter: (c: ScriptCharacter) => void;
  onAddProp: () => void;
  onDeleteSelected: () => void;
  onClose?: () => void;
}

type Tab = "characters" | "props";

/**
 * Stage directions panel: tabs for Characters and Props (shared Tabs
 * component). List entries are selectable and stay in sync with the 2D stage
 * selection (both ways); Add / Delete act on the current tab; the bottom
 * half shows the selected item's details (currently just its name).
 */
export function BlockingStageDirectionsPanel(props: BlockingStageDirectionsPanelProps) {
  const { t } = useTranslation("blocking");
  const [tab, setTab] = useState<Tab>("characters");
  // character selected in the list that has no marker on stage yet
  const [pendingCharId, setPendingCharId] = useState<string | null>(null);

  const { state, characters, selectedId, onSelect, onAddCharacter } = props;
  const selectedEl = selectedId ? findElement(state, selectedId) : undefined;

  const charMarkerId = (charId: string) => `char-${charId}`;
  const missing = useMemo(() => missingCharacters(state, characters), [state, characters]);

  const handleCharacterClick = (charId: string) => {
    setPendingCharId(charId);
    const markerId = charMarkerId(charId);
    onSelect(findElement(state, markerId) ? markerId : null);
  };

  const handlePropClick = (id: string) => {
    setPendingCharId(null);
    onSelect(id === selectedId ? null : id);
  };

  const selectedCharacter =
    selectedEl?.kind === "character" && selectedEl.refId
      ? characters.find((c) => c.id === selectedEl.refId)
      : (pendingCharId && characters.find((c) => c.id === pendingCharId)) || undefined;

  const canAddCharacter =
    tab === "characters" &&
    (selectedCharacter ? missing.some((c) => c.id === selectedCharacter.id) : missing.length > 0);
  const handleAddCharacter = () => {
    const target =
      selectedCharacter && missing.some((c) => c.id === selectedCharacter.id)
        ? selectedCharacter
        : missing[0];
    if (target) onAddCharacter(target);
  };
  const canDelete =
    selectedEl !== undefined &&
    (tab === "props" ? selectedEl.kind === "prop" : selectedEl.kind === "character");

  const detailsLabel = selectedEl ? selectedEl.label : selectedCharacter?.label;

  const charactersList: ReactNode = (
    <ul className={styles.list}>
      {characters.map((c) => {
        const markerId = charMarkerId(c.id);
        const onStage = Boolean(findElement(state, markerId));
        const isSel = selectedId === markerId || (pendingCharId === c.id && !onStage);
        return (
          <li key={c.id}>
            <button
              type="button"
              className={isSel ? styles.itemActive : styles.item}
              aria-pressed={isSel}
              onClick={() => handleCharacterClick(c.id)}
            >
              {c.label}
              {!onStage ? ` (${t("panels.notOnStage")})` : ""}
            </button>
          </li>
        );
      })}
    </ul>
  );

  const propsList: ReactNode = (
    <ul className={styles.list}>
      {state.elements
        .filter((el): el is StageElement & { kind: "prop" } => el.kind === "prop")
        .map((el) => (
          <li key={el.id}>
            <button
              type="button"
              className={selectedId === el.id ? styles.itemActive : styles.item}
              aria-pressed={selectedId === el.id}
              onClick={() => handlePropClick(el.id)}
            >
              {el.label}
            </button>
          </li>
        ))}
    </ul>
  );

  return (
    <Panel title={t("panels.stageDirections")} icon="staging" onClose={props.onClose}>
      <div className={styles.actions}>
        <Button
          icon="new"
          ariaLabel={tab === "characters" ? t("stage.addCharacter") : t("stage.addProp")}
          onClick={tab === "characters" ? handleAddCharacter : props.onAddProp}
          disabled={tab === "characters" ? !canAddCharacter : false}
        />
        <Button
          icon="delete"
          ariaLabel={t("stage.delete")}
          onClick={props.onDeleteSelected}
          disabled={!canDelete}
        />
      </div>
      <Tabs
        activeTab={tab === "characters" ? 0 : 1}
        onTabChange={(i) => setTab(i === 0 ? "characters" : "props")}
        tabs={[
          { name: t("panels.charactersTab"), ContentComponent: charactersList },
          { name: t("panels.propsTab"), ContentComponent: propsList },
        ]}
      />
      <div className={styles.details}>
        <div className={styles.detailsTitle}>{t("panels.details")}</div>
        <div>{detailsLabel ?? t("panels.nothingSelected")}</div>
      </div>
    </Panel>
  );
}

export default BlockingStageDirectionsPanel;
