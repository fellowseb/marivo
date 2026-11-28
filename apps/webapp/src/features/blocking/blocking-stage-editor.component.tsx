import { useMemo, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import BlockingStageCanvas from "./blocking-stage-canvas.component";
import {
  addCharacter,
  createProp,
  findElement,
  missingCharacters,
  moveElement,
  removeElement,
  resizeElement,
  updateElement,
  type ScriptCharacter,
} from "./stage-state.lib";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-editor.module.css";

export interface BlockingStageEditorProps {
  state: StagePlanState;
  characters: ScriptCharacter[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** apply a new plan state (undo stack + autosave) */
  onCommit: (next: StagePlanState) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  gridMm: number;
  saving: boolean;
  saveError: string | null;
}

/**
 * Stage editor (#210): Konva canvas + toolbar. Add script characters and
 * props, drag to position (snap to grid), resize/rotate via the
 * transformer, undo/redo, keyboard operability (arrows nudge, Delete
 * removes, Escape deselects) and a visually-hidden element list for
 * screen readers / Tab navigation.
 */
export function BlockingStageEditor(props: BlockingStageEditorProps) {
  const { t } = useTranslation("blocking");
  const { state, selectedId } = props;
  const [charToAdd, setCharToAdd] = useState("");
  const missing = useMemo(
    () => missingCharacters(state, props.characters),
    [state, props.characters],
  );

  const selected = selectedId ? findElement(state, selectedId) : undefined;

  const handleMove = (id: string, xMm: number, yMm: number) => {
    props.onCommit(moveElement(state, id, xMm, yMm, props.snapEnabled ? props.gridMm : 0));
  };

  const handleTransformEnd = (
    id: string,
    patch: {
      xMm?: number;
      yMm?: number;
      rotationDeg?: number;
      widthMm?: number;
      heightMm?: number;
    },
  ) => {
    // position from a transform (rotate/resize around the center) is NOT
    // grid-snapped — snapping it here would make the element jump on release;
    // only the size is snapped
    const el = findElement(state, id);
    let next = updateElement(state, id, {
      xMm: patch.xMm ?? el?.xMm ?? 0,
      yMm: patch.yMm ?? el?.yMm ?? 0,
      rotationDeg: patch.rotationDeg ?? el?.rotationDeg ?? 0,
    });
    if (patch.widthMm !== undefined && patch.heightMm !== undefined) {
      next = resizeElement(
        next,
        id,
        patch.widthMm,
        patch.heightMm,
        props.snapEnabled ? props.gridMm : 0,
      );
    }
    props.onCommit(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!selected) return;
    const step = props.gridMm * (e.shiftKey ? 10 : 1);
    let next: StagePlanState | null = null;
    switch (e.key) {
      case "ArrowLeft":
        next = moveElement(
          state,
          selected.id,
          selected.xMm - step,
          selected.yMm,
          props.snapEnabled ? props.gridMm : 0,
        );
        break;
      case "ArrowRight":
        next = moveElement(
          state,
          selected.id,
          selected.xMm + step,
          selected.yMm,
          props.snapEnabled ? props.gridMm : 0,
        );
        break;
      case "ArrowUp":
        next = moveElement(
          state,
          selected.id,
          selected.xMm,
          selected.yMm - step,
          props.snapEnabled ? props.gridMm : 0,
        );
        break;
      case "ArrowDown":
        next = moveElement(
          state,
          selected.id,
          selected.xMm,
          selected.yMm + step,
          props.snapEnabled ? props.gridMm : 0,
        );
        break;
      case "Delete":
      case "Backspace":
        next = removeElement(state, selected.id);
        props.onSelect(null);
        break;
      case "Escape":
        props.onSelect(null);
        return;
      default:
        return;
    }
    e.preventDefault();
    if (next) props.onCommit(next);
  };

  const handleAddCharacter = () => {
    const c = props.characters.find((ch) => ch.id === charToAdd);
    if (!c) return;
    props.onCommit(addCharacter(state, c));
    setCharToAdd("");
  };

  const propCounter = state.elements.filter((el) => el.kind === "prop").length + 1;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.title}>{t("stage.editorTitle")}</div>
        <div className={styles.toolbar} role="toolbar" aria-label={t("stage.editorTitle")}>
          <select
            className={styles.select}
            aria-label={t("stage.selectCharacter")}
            value={charToAdd}
            onChange={(e) => setCharToAdd(e.target.value)}
            disabled={missing.length === 0}
          >
            <option value="" disabled>
              {missing.length === 0 ? t("stage.noCharacters") : t("stage.selectCharacter")}
            </option>
            {missing.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <Button
            icon="new"
            ariaLabel={t("stage.addCharacter")}
            onClick={handleAddCharacter}
            disabled={!charToAdd}
          />
          <Button
            icon="new"
            ariaLabel={t("stage.addProp")}
            onClick={() =>
              props.onCommit(
                createProp(state, `${t("stage.propLabel")} ${propCounter}`, props.gridMm),
              )
            }
          />
          <Button
            icon="delete"
            ariaLabel={t("stage.delete")}
            onClick={() => {
              if (selected) {
                props.onCommit(removeElement(state, selected.id));
                props.onSelect(null);
              }
            }}
            disabled={!selected}
          />
          <Button
            icon="undo"
            ariaLabel={t("stage.undo")}
            onClick={props.onUndo}
            disabled={!props.canUndo}
          />
          <Button
            icon="redo"
            ariaLabel={t("stage.redo")}
            onClick={props.onRedo}
            disabled={!props.canRedo}
          />
          <Button
            icon={props.snapEnabled ? "accept" : "close"}
            ariaLabel={t("stage.snap")}
            onClick={props.onToggleSnap}
          />
        </div>
        <div className={styles.status} aria-live="polite">
          {props.saving
            ? t("stage.saving")
            : props.saveError
              ? t("stage.saveError", { message: props.saveError })
              : ""}
        </div>
      </div>
      <BlockingStageCanvas
        state={state}
        label={t("stage.label")}
        editable
        snapEnabled={props.snapEnabled}
        gridMm={props.gridMm}
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        onMove={handleMove}
        onTransformEnd={handleTransformEnd}
        onKeyDown={handleKeyDown}
      />
      {/* visually-hidden textual representation: Tab-accessible element list */}
      <ul className={styles.srOnly} aria-label={t("stage.elementsList")}>
        {state.elements.length === 0 ? <li>{t("stage.emptyList")}</li> : null}
        {state.elements.map((el) => (
          <li key={el.id}>
            <button
              type="button"
              aria-pressed={el.id === props.selectedId}
              onClick={() => props.onSelect(el.id === props.selectedId ? null : el.id)}
            >
              {el.label}
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.srOnly} aria-live="polite">
        {selected ? t("stage.selected", { label: selected.label }) : ""}
      </div>
    </div>
  );
}

export default BlockingStageEditor;
