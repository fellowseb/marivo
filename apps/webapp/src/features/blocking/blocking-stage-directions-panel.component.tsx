import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Icon from "../../components/icon.component";
import Panel from "../../components/panel.component";
import Select, { type SelectItem } from "../../components/select.component";
import Combobox from "../../components/combobox.component";
import VisualPreview from "./blocking-visual-preview.component";
import ConfigurationDialog, {
  type ConfigurationDialogValues,
  type ElementDialogValues,
} from "./blocking-configuration-dialog.component";
import {
  activeConfiguration,
  canMoveElementOrder,
  createConfiguration,
  findElement,
  missingCharacters,
  missingElements,
  type ScriptCharacter,
} from "./stage-state.lib";
import type { ElementConfiguration, StageElement, StagePlanState } from "./stage-plan.models";
import { STAGE_COLORS } from "./blocking.config";
import styles from "./blocking-stage-directions-panel.module.css";

type DialogState =
  | { mode: "create"; kind: "prop" | "character" }
  | { mode: "edit"; elementId: string; configurationId: string }
  | { mode: "add"; elementId: string; kind: "prop" | "character" }
  | null;

interface BlockingStageDirectionsPanelProps {
  state: StagePlanState;
  characters: ScriptCharacter[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** disabled in movement-cue edit mode (#249): the panel content is inert */
  disabled?: boolean;
  onAddCharacter: (c: ScriptCharacter, config?: ElementConfiguration) => void;
  onCreateProp: (label: string, config?: ElementConfiguration) => void;
  onDeleteSelected: () => void;
  /** switch the element's active configuration (#238) */
  onSwitchConfiguration: (elementId: string, configurationId: string) => void;
  /** update an existing configuration (#238, edit from the Details pane) */
  onUpdateConfiguration: (
    elementId: string,
    configurationId: string,
    values: ConfigurationDialogValues,
  ) => void;
  /** add a new configuration to an existing element (#238) */
  onAddConfiguration: (elementId: string, values: ConfigurationDialogValues) => void;
  /** remove a configuration (at least one must remain) (#238) */
  onRemoveConfiguration: (elementId: string, configurationId: string) => void;
  /** change the z-order of the element within its layer (#238) */
  onMoveElement: (elementId: string, direction: -1 | 1) => void;
  /** flag a prop as on/off stage (off-stage props stay in the list) (#238) */
  onSetOnStage: (elementId: string, onStage: boolean) => void;
  /** live (uncommitted) position/orientation of the element being dragged */
  livePatch?: { id: string; xMm?: number; yMm?: number; rotationDeg?: number } | null;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * Stage directions panel (#296): a single list merging characters and props
 * — each row carries a kind icon (user for characters, prop for props), like
 * the cue-kind icons in the Cues panel. Below the list: Add to stage /
 * Remove from stage / Move up / Move down (contextual to the selection), then
 * "Add character" and "Add prop" which open the create dialog. The Details
 * section shows the selected entry. List entries stay in sync with the 2D
 * stage selection (both ways).
 */
export function BlockingStageDirectionsPanel(props: BlockingStageDirectionsPanelProps) {
  const { t } = useTranslation("blocking");
  // character selected in the list that has no marker on stage yet
  const [pendingCharId, setPendingCharId] = useState<string | null>(null);
  // prop selected in the list that is currently off stage
  const [pendingPropId, setPendingPropId] = useState<string | null>(null);
  // characters created from this panel (not present in the script)
  const [createdCharacters, setCreatedCharacters] = useState<ScriptCharacter[]>([]);
  // configuration dialog (#238): create from a tab's Create button, or edit
  // the active configuration from the Details pane
  const [dialog, setDialog] = useState<DialogState>(null);
  // true when the latest selection change came from a click in the list
  // (as opposed to the 2D view, e.g. ESC clearing the canvas selection)
  const listSelectRef = useRef(false);

  const { state, characters, selectedId, onSelect, onAddCharacter } = props;
  const selectedEl = selectedId ? findElement(state, selectedId) : undefined;

  const charMarkerId = (charId: string) => `char-${charId}`;
  const allCharacters = useMemo(
    () => [...characters, ...createdCharacters],
    [characters, createdCharacters],
  );
  const missing = useMemo(() => missingCharacters(state, characters), [state, characters]);

  const handleCharacterClick = (charId: string) => {
    listSelectRef.current = true;
    setPendingCharId(charId);
    const markerId = charMarkerId(charId);
    onSelect(findElement(state, markerId) ? markerId : null);
  };

  const handlePropClick = (id: string) => {
    listSelectRef.current = true;
    setPendingCharId(null);
    const el = findElement(state, id);
    const onStage = el?.onStage !== false;
    setPendingPropId(onStage ? null : id);
    onSelect(onStage ? (id === selectedId ? null : id) : null);
  };

  // When the canvas selection is cleared from the 2D view (e.g. ESC), also
  // drop the pending list selection so the Details section empties. A null
  // coming from a list click above must keep the pending item.
  useEffect(() => {
    if (selectedId === null && !listSelectRef.current) {
      setPendingCharId(null);
      setPendingPropId(null);
    }
    listSelectRef.current = false;
  }, [selectedId]);

  const selectedCharacter =
    selectedEl?.kind === "character" && selectedEl.refId
      ? allCharacters.find((c) => c.id === selectedEl.refId)
      : (pendingCharId && allCharacters.find((c) => c.id === pendingCharId)) || undefined;

  const canAddCharacter = selectedCharacter
    ? missing.some((c) => c.id === selectedCharacter.id)
    : missing.length > 0;
  const handleAddCharacter = () => {
    const target =
      selectedCharacter && missing.some((c) => c.id === selectedCharacter.id)
        ? selectedCharacter
        : missing[0];
    if (target) {
      setPendingCharId(null);
      onAddCharacter(target);
      onSelect(charMarkerId(target.id));
    }
  };

  // Remove from stage: a removed character loses its marker (the character
  // stays in the list) and a removed prop is flagged off-stage (it stays in
  // the list too). The canvas selection is cleared by the parent, but the
  // item stays selected in the list.
  const handleRemoveFromStage = () => {
    listSelectRef.current = true;
    if (selectedEl?.kind === "character" && selectedEl.refId) {
      setPendingCharId(selectedEl.refId);
      setPendingPropId(null);
      props.onDeleteSelected();
    } else if (selectedEl?.kind === "prop") {
      setPendingPropId(selectedEl.id);
      setPendingCharId(null);
      props.onSetOnStage(selectedEl.id, false);
    }
  };

  // Props: mirror of the characters' add-to-stage. The prop pool is the list
  // itself — off-stage props (onStage === false) are the ones to add.
  const missingProps = useMemo(() => missingElements(state, "prop"), [state]);
  const selectedProp =
    selectedEl?.kind === "prop"
      ? selectedEl
      : pendingPropId
        ? findElement(state, pendingPropId)
        : undefined;
  const canAddProp = selectedProp ? selectedProp.onStage === false : missingProps.length > 0;
  const handleAddPropToStage = () => {
    const target = selectedProp && selectedProp.onStage === false ? selectedProp : missingProps[0];
    if (target) {
      setPendingPropId(null);
      props.onSetOnStage(target.id, true);
      onSelect(target.id);
    }
  };

  // single "Add to stage" button for the merged list (#296): a missing
  // character gets its marker; an off-stage prop is flagged on-stage
  const canAddToStage = canAddCharacter || canAddProp;
  const handleAddToStage = () => {
    if (selectedCharacter && missing.some((c) => c.id === selectedCharacter.id)) {
      handleAddCharacter();
    } else if (selectedProp && selectedProp.onStage === false) {
      handleAddPropToStage();
    } else if (missing.length > 0) {
      handleAddCharacter();
    } else {
      handleAddPropToStage();
    }
  };

  // Create opens the element dialog (element name + first configuration);
  // the element is only created on save
  const handleCreateCharacterSave = (values: ElementDialogValues) => {
    const c: ScriptCharacter = {
      id: crypto.randomUUID(),
      label: values.elementName,
    };
    const config = createConfiguration(values.configuration);
    setCreatedCharacters((prev) => [...prev, c]);
    setPendingCharId(null);
    onAddCharacter(c, config);
    onSelect(charMarkerId(c.id));
    setDialog(null);
  };

  const handleCreatePropSave = (values: ElementDialogValues) => {
    props.onCreateProp(values.elementName, createConfiguration(values.configuration));
    setDialog(null);
  };

  const handleEditSave = (values: ElementDialogValues) => {
    if (dialog?.mode === "edit") {
      props.onUpdateConfiguration(dialog.elementId, dialog.configurationId, values.configuration);
    }
    setDialog(null);
  };

  const handleAddConfigurationSave = (values: ElementDialogValues) => {
    if (dialog?.mode === "add") {
      props.onAddConfiguration(dialog.elementId, values.configuration);
    }
    setDialog(null);
  };

  const editInitialValues = (): ElementDialogValues | undefined => {
    if (dialog?.mode !== "edit" && dialog?.mode !== "add") return undefined;
    const el = findElement(state, dialog.elementId);
    const cfg =
      dialog.mode === "edit"
        ? el?.configurations?.find((c) => c.id === dialog.configurationId)
        : undefined;
    return {
      elementName: el?.label ?? "",
      configuration: {
        name: cfg?.name ?? t("configurationDialog.defaultConfigName"),
        description: cfg?.description,
        visualId: cfg?.visualId ?? (el?.kind === "character" ? "character-base" : "prop-rect"),
        // match what the 2D view actually renders for this element kind
        color:
          cfg?.color ?? (el?.kind === "character" ? STAGE_COLORS.character : STAGE_COLORS.prop),
        widthMm: cfg?.widthMm ?? el?.widthMm ?? 800,
        heightMm: cfg?.heightMm ?? el?.heightMm ?? 600,
        params: cfg?.params,
      },
    };
  };

  // default element name in create mode: PROP X / CHARACTER X
  const defaultElementName = (kind: "prop" | "character") =>
    kind === "prop"
      ? t("configurationDialog.defaultPropName", {
          n: state.elements.filter((el) => el.kind === "prop").length + 1,
        })
      : t("configurationDialog.defaultCharacterName", { n: allCharacters.length + 1 });

  // remove-from-stage applies to a character marker or an on-stage prop
  const canRemoveFromStage =
    selectedEl?.kind === "character" ||
    (selectedEl?.kind === "prop" && selectedEl.onStage !== false);
  // z-order moves apply to the selected element, within its own layer
  const moveSel = selectedEl;
  // later in the layer array = painted on top in the 2D view
  const canMoveUp = moveSel ? canMoveElementOrder(state, moveSel.id, 1) : false;
  const canMoveDown = moveSel ? canMoveElementOrder(state, moveSel.id, -1) : false;
  // Details shows the selected stage element, or the pending list selection
  // (a not-on-stage character / off-stage prop clicked in the list)
  const detailsLabel =
    selectedEl?.label ??
    selectedCharacter?.label ??
    (pendingPropId ? findElement(state, pendingPropId)?.label : undefined);
  // while dragging/transforming on the 2D view, show the live position/orientation
  const displayEl =
    selectedEl && props.livePatch?.id === selectedEl.id
      ? {
          ...selectedEl,
          xMm: props.livePatch.xMm ?? selectedEl.xMm,
          yMm: props.livePatch.yMm ?? selectedEl.yMm,
          rotationDeg: props.livePatch.rotationDeg ?? selectedEl.rotationDeg,
        }
      : selectedEl;

  // active configuration row of the Details props table (#238, aligned with
  // the Cues panel's selected-cue table: muted label left, control right)
  const configRow = (el: StageElement) => {
    const cfg = activeConfiguration(el);
    const configs = el.configurations ?? [];
    return (
      <>
        <span className={styles.propLabel}>{t("panels.configuration")}</span>
        <span className={styles.configValue}>
          {configs.length > 0 ? (
            <Combobox
              ariaLabel={t("panels.configuration")}
              options={configs.map((c) => ({
                id: c.id,
                label: c.name,
                // mini rendering of the configuration on the far right of each option
                suffix: configVisual(el.kind, c, el),
              }))}
              value={el.activeConfigurationId ?? configs[0].id}
              onChange={(configurationId) => props.onSwitchConfiguration(el.id, configurationId)}
            />
          ) : null}
          {cfg ? (
            <span className={styles.configActions}>
              <Button
                icon="new"
                size="small"
                ariaLabel={t("configurationDialog.add")}
                title={t("configurationDialog.add")}
                onClick={() => setDialog({ mode: "add", elementId: el.id, kind: el.kind })}
              />
              <Button
                icon="settings"
                size="small"
                ariaLabel={t("configurationDialog.edit")}
                title={t("configurationDialog.edit")}
                onClick={() =>
                  setDialog({ mode: "edit", elementId: el.id, configurationId: cfg.id })
                }
              />
              <Button
                icon="delete"
                size="small"
                ariaLabel={t("configurationDialog.remove")}
                title={t("configurationDialog.remove")}
                disabled={configs.length <= 1}
                onClick={() => props.onRemoveConfiguration(el.id, cfg.id)}
              />
            </span>
          ) : null}
        </span>
      </>
    );
  };

  // mini rendering of a configuration, used as the far-right suffix of list
  // rows and combobox options (#238)
  const configVisual = (
    kind: "character" | "prop",
    cfg:
      | {
          visualId: string;
          color?: string;
          widthMm: number;
          heightMm: number;
          params?: Record<string, string | number>;
        }
      | undefined,
    el: StageElement | undefined,
  ) => (
    <VisualPreview
      kind={kind}
      visualId={cfg?.visualId ?? (kind === "character" ? "character-base" : "prop-rect")}
      params={cfg?.params}
      color={
        cfg?.color ??
        (el
          ? el.kind === "character"
            ? STAGE_COLORS.character
            : (el.color ?? STAGE_COLORS.prop)
          : kind === "character"
            ? STAGE_COLORS.character
            : STAGE_COLORS.prop)
      }
      widthMm={cfg?.widthMm ?? el?.widthMm ?? 800}
      heightMm={cfg?.heightMm ?? el?.heightMm ?? 600}
      sizePx={22}
    />
  );

  // one merged list (#296): characters first, then props, each displayed
  // topmost-first (the 2D paints later elements on top, so the Select shows
  // the layer array reversed, #238). A leading icon marks the kind, like
  // the cue-kind icons in the Cues panel.
  const items: SelectItem[] = [
    ...[...allCharacters].reverse().map((c): SelectItem => {
      const markerId = charMarkerId(c.id);
      const marker = findElement(state, markerId);
      const onStage = Boolean(marker);
      const isSel = selectedId === markerId || (pendingCharId === c.id && !onStage);
      return {
        id: c.id,
        label: c.label,
        selected: isSel,
        prefix: <Icon value="character" size="small" mode="primary" />,
        suffix: marker ? (
          <span className={styles.itemSuffix}>
            <Icon value="layerSingle" size="small" mode="primary" />
            {configVisual("character", activeConfiguration(marker), marker)}
          </span>
        ) : undefined,
      };
    }),
    ...state.elements
      .filter((el): el is StageElement & { kind: "prop" } => el.kind === "prop")
      .reverse()
      .map((el): SelectItem => {
        const onStage = el.onStage !== false;
        const isSel = selectedId === el.id || (pendingPropId === el.id && !onStage);
        return {
          id: el.id,
          label: el.label,
          selected: isSel,
          prefix: <Icon value="prop" size="small" mode="primary" />,
          suffix: onStage ? (
            <span className={styles.itemSuffix}>
              <Icon value="layerSingle" size="small" mode="primary" />
              {configVisual("prop", activeConfiguration(el), el)}
            </span>
          ) : undefined,
        };
      }),
  ];

  // a click on a row: character ids and prop element ids are distinct
  // namespaces — dispatch on which pool the id belongs to
  const handleItemClick = (id: string) => {
    if (allCharacters.some((c) => c.id === id)) handleCharacterClick(id);
    else handlePropClick(id);
  };

  const content: ReactNode = (
    <div className={styles.tabContent}>
      <Select items={items} onSelect={handleItemClick} />
      <div className={styles.actions}>
        <Button
          icon="addToStage"
          size="small"
          ariaLabel={t("stage.addToStage")}
          title={t("stage.addToStage")}
          onClick={handleAddToStage}
          disabled={!canAddToStage}
        />
        <Button
          icon="removeFromStage"
          size="small"
          ariaLabel={t("stage.removeFromStage")}
          title={t("stage.removeFromStage")}
          onClick={handleRemoveFromStage}
          disabled={!canRemoveFromStage}
        />
        <Button
          icon="asc"
          size="small"
          ariaLabel={t("stage.moveUp")}
          title={t("stage.moveUp")}
          onClick={() => moveSel && props.onMoveElement(moveSel.id, 1)}
          disabled={!canMoveUp}
        />
        <Button
          icon="desc"
          size="small"
          ariaLabel={t("stage.moveDown")}
          title={t("stage.moveDown")}
          onClick={() => moveSel && props.onMoveElement(moveSel.id, -1)}
          disabled={!canMoveDown}
        />
        <Button
          icon="character"
          size="small"
          customClassNames={[styles.createAction]}
          ariaLabel={t("stage.addCharacter")}
          title={t("stage.addCharacter")}
          onClick={() => setDialog({ mode: "create", kind: "character" })}
        />
        <Button
          icon="prop"
          size="small"
          ariaLabel={t("stage.addProp")}
          title={t("stage.addProp")}
          onClick={() => setDialog({ mode: "create", kind: "prop" })}
        />
      </div>
      {/* Details section, aligned with the Cues panel's selected-cue table:
          label-left / value-right grid, no title; hidden when nothing is
          selected, like the Cues panel (#296) */}
      {detailsLabel ? (
        <div className={styles.details} aria-label={t("panels.details")}>
          <div className={styles.propsTable}>
            <span className={styles.propLabel}>{t("panels.name")}</span>
            <span className={styles.propValue}>{detailsLabel}</span>
            {displayEl ? configRow(displayEl) : null}
            {displayEl ? (
              <>
                <span className={styles.propLabel}>{t("panels.position")}</span>
                <span className={styles.propValue}>
                  {t("panels.positionValue", { x: displayEl.xMm, y: displayEl.yMm })}
                </span>
                <span className={styles.propLabel}>{t("panels.orientation")}</span>
                <span className={styles.propValue}>
                  {t("panels.orientationValue", { deg: displayEl.rotationDeg ?? 0 })}
                </span>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <>
      <Panel
        title={t("panels.stageDirections")}
        icon="staging"
        closeLabel={t("panels.closePanel")}
        onClose={props.onClose}
        collapsed={props.collapsed}
        onToggleCollapsed={props.onToggleCollapsed}
        headerRef={props.headerRef}
        collapseLabel={t("panels.collapsePanel")}
        expandLabel={t("panels.expandPanel")}
      >
        <div
          className={props.disabled ? styles.disabledBody : undefined}
          aria-disabled={props.disabled || undefined}
        >
          {content}
        </div>
      </Panel>
      {dialog ? (
        <ConfigurationDialog
          mode={dialog.mode}
          kind={
            dialog.mode === "create" || dialog.mode === "add"
              ? dialog.kind
              : (findElement(state, dialog.elementId)?.kind ?? "prop")
          }
          initial={editInitialValues()}
          defaultElementName={
            dialog.mode === "create" ? defaultElementName(dialog.kind) : undefined
          }
          onSave={
            dialog.mode === "edit"
              ? handleEditSave
              : dialog.mode === "add"
                ? handleAddConfigurationSave
                : dialog.kind === "prop"
                  ? handleCreatePropSave
                  : handleCreateCharacterSave
          }
          onCancel={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}

export default BlockingStageDirectionsPanel;
