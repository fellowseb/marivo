import { type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import BlockingStageCanvas from "./blocking-stage-canvas.component";
import { findElement, moveElement, removeElement, updateElement } from "./stage-state.lib";
import type { Pose } from "./blocking.models";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-editor.module.css";

export interface BlockingStageEditorProps {
  state: StagePlanState;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** stage items are movable/rotatable only in stage-item-selected mode (#293) */
  itemsMovable?: boolean;
  /** elements covered by a movement at the playhead cannot be moved (#293, option A) */
  blockedMoveIds?: ReadonlySet<string>;
  /** intercept pose commits (drag/rotate/nudge) — e.g. to retarget a movement's `to` (#293, option C) */
  onPoseCommit?: (id: string, next: StagePlanState) => void;
  /** apply a new plan state (undo stack + autosave) */
  onCommit: (next: StagePlanState) => void;
  /** live (uncommitted) position/orientation while dragging/transforming */
  onLiveChange?: (id: string, patch: { xMm?: number; yMm?: number; rotationDeg?: number }) => void;
  snapEnabled: boolean;
  gridMm: number;
  /** show the snap-grid overlay on the plan (#312) */
  showGrid?: boolean;
  /** simplified B&W render mode (#330 phase 3) */
  simplifiedView?: boolean;
  /** selected movement cue: other objects dimmed, from/to ghosts drawn (#249) */
  focusMovementCue?: { elementId: string; from: Pose; to: Pose } | null;
  /**
   * resolved pose per element at the playhead (#249): interpolated inside a
   * movement cue, kept at the cue's end pose afterwards
   */
  poseByElement?: Map<string, Pose>;
  /** ids of the stage elements currently speaking (yellow border) (#249) */
  speakingElementIds?: ReadonlySet<string>;
  /** drag of a from/to ghost in movement-cue edit mode (#249) */
  onGhostMove?: (which: "from" | "to", pose: Pose) => void;
  /** prop placement draft (#330): ghost follows the cursor, click places */
  placementDraft?: { widthMm: number; heightMm: number } | null;
  onPlaceDraft?: (xMm: number, yMm: number) => void;
  onCancelPlacement?: () => void;
}

/**
 * Stage editor (#210): the Konva canvas plus keyboard operability (arrows
 * nudge, Delete removes, Escape deselects) and a visually-hidden element
 * list for screen readers / Tab navigation. Add/Delete/undo/redo/snap live
 * in the page toolbar and the right-side panels.
 */
export function BlockingStageEditor(props: BlockingStageEditorProps) {
  const { t } = useTranslation("blocking");
  const { state, selectedId } = props;
  const selected = selectedId ? findElement(state, selectedId) : undefined;

  const commitPose = (id: string, next: StagePlanState) => {
    if (props.onPoseCommit) props.onPoseCommit(id, next);
    else props.onCommit(next);
  };

  const handleMove = (id: string, xMm: number, yMm: number) => {
    commitPose(id, moveElement(state, id, xMm, yMm, props.snapEnabled ? props.gridMm : 0));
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
    // position from a transform (rotate around the center) is NOT grid-snapped
    // — snapping it here would make the element jump on release. Dimensions are
    // never changed from the 2D view (#238): they come from the active
    // configuration, so patch.widthMm/heightMm are ignored.
    const el = findElement(state, id);
    const next = updateElement(state, id, {
      xMm: patch.xMm ?? el?.xMm ?? 0,
      yMm: patch.yMm ?? el?.yMm ?? 0,
      rotationDeg: patch.rotationDeg ?? el?.rotationDeg ?? 0,
    });
    commitPose(id, next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // armed placement draft (#330): Escape cancels it, everything else waits
    if (props.placementDraft) {
      if (e.key === "Escape") props.onCancelPlacement?.();
      return;
    }
    // in movement-cue edit mode, arrows/others don't apply. Escape must
    // BUBBLE to the window listener in the tab (which clears the selected
    // cue and exits the mode) — stopPropagation here would swallow it,
    // e.g. when the canvas has focus after clicking the viewer background
    if (props.focusMovementCue) {
      return;
    }
    if ((props.itemsMovable ?? true) === false) return;
    if (!selected) return;
    // an element covered by a movement at the playhead is owned by that
    // movement: no arrow nudges there (#293, option A)
    if (e.key.startsWith("Arrow") && props.blockedMoveIds?.has(selected.id)) return;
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
    if (next) commitPose(selected.id, next);
  };

  return (
    <div className={styles.container}>
      <BlockingStageCanvas
        state={state}
        label={t("stage.label")}
        editable
        snapEnabled={props.snapEnabled}
        gridMm={props.gridMm}
        showGrid={props.showGrid}
        simplified={props.simplifiedView}
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        itemsMovable={props.itemsMovable ?? true}
        blockedMoveIds={props.blockedMoveIds}
        onMove={handleMove}
        onTransformEnd={handleTransformEnd}
        onLiveChange={props.onLiveChange}
        onKeyDown={handleKeyDown}
        focusMovementCue={props.focusMovementCue}
        poseByElement={props.poseByElement}
        speakingElementIds={props.speakingElementIds}
        onGhostMove={props.onGhostMove}
        placementDraft={props.placementDraft}
        onPlaceDraft={props.onPlaceDraft}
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
