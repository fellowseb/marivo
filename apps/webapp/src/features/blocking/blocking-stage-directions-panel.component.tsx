import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Icon from "../../components/icon.component";
import Panel from "../../components/panel.component";
import Select, { type SelectItem } from "../../components/select.component";
import Tabs from "../../components/tabs.component";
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

type Tab = "characters" | "props";

/**
 * Stage directions panel: tabs for Characters and Props (shared Tabs
 * component). Each tab owns its action buttons (Add / Create / Delete), its
 * selectable list and its Details section. List entries stay in sync with
 * the 2D stage selection (both ways). "Create" adds a brand-new character
 * that is not part of the script.
 */
export function BlockingStageDirectionsPanel(props: BlockingStageDirectionsPanelProps) {
  const { t } = useTranslation("blocking");
  const [tab, setTab] = useState<Tab>("characters");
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

  // Selecting a character/prop on the 2D view switches to the matching tab
  useEffect(() => {
    const el = selectedId ? findElement(state, selectedId) : undefined;
    if (el?.kind === "character") setTab("characters");
    else if (el?.kind === "prop") setTab("props");
  }, [selectedId, state]);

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

  const canDeleteCharacter = selectedEl?.kind === "character";
  const canDeleteProp = selectedEl?.kind === "prop" && selectedEl.onStage !== false;
  // z-order moves apply to the selected element of the current tab's kind
  const moveSel =
    selectedEl && selectedEl.kind === (tab === "characters" ? "character" : "prop")
      ? selectedEl
      : undefined;
  // later in the layer array = painted on top in the 2D view
  const canMoveUp = moveSel ? canMoveElementOrder(state, moveSel.id, 1) : false;
  const canMoveDown = moveSel ? canMoveElementOrder(state, moveSel.id, -1) : false;
  const characterDetails =
    selectedEl?.kind === "character" ? selectedEl.label : selectedCharacter?.label;
  const propDetails = selectedEl?.kind === "prop" ? selectedEl.label : undefined;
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
  const characterDetailsEl = displayEl?.kind === "character" ? displayEl : undefined;
  const propDetailsEl = displayEl?.kind === "prop" ? displayEl : undefined;

  // position (top-left, mm) + orientation (deg) + active configuration (#238)
  // of the selected stage element
  const detailsMeta = (el: StageElement | undefined) => {
    if (!el) return null;
    const cfg = activeConfiguration(el);
    const configs = el.configurations ?? [];
    return (
      <div className={styles.detailsMeta}>
        <div className={styles.configInfo}>
          <div className={styles.configNameRow}>
            <span>{t("panels.configuration")}</span>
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
          </div>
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
        </div>
        <div>{t("panels.position", { x: el.xMm, y: el.yMm })}</div>
        <div>{t("panels.orientation", { deg: el.rotationDeg ?? 0 })}</div>
      </div>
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

  // lists are displayed topmost-first: the 2D paints later elements on top,
  // so the Select shows the layer array reversed (#238)
  const charactersItems: SelectItem[] = [...allCharacters].reverse().map((c) => {
    const markerId = charMarkerId(c.id);
    const marker = findElement(state, markerId);
    const onStage = Boolean(marker);
    const isSel = selectedId === markerId || (pendingCharId === c.id && !onStage);
    return {
      id: c.id,
      label: c.label,
      selected: isSel,
      suffix: marker ? (
        <span className={styles.itemSuffix}>
          <Icon value="layerSingle" size="small" mode="primary" />
          {configVisual("character", activeConfiguration(marker), marker)}
        </span>
      ) : undefined,
    };
  });

  const propsItems: SelectItem[] = state.elements
    .filter((el): el is StageElement & { kind: "prop" } => el.kind === "prop")
    .reverse()
    .map((el) => {
      const onStage = el.onStage !== false;
      const isSel = selectedId === el.id || (pendingPropId === el.id && !onStage);
      return {
        id: el.id,
        label: el.label,
        selected: isSel,
        suffix: onStage ? (
          <span className={styles.itemSuffix}>
            <Icon value="layerSingle" size="small" mode="primary" />
            {configVisual("prop", activeConfiguration(el), el)}
          </span>
        ) : undefined,
      };
    });

  const charactersContent: ReactNode = (
    <div className={styles.tabContent}>
      <Select items={charactersItems} onSelect={handleCharacterClick} />
      <div className={styles.actions}>
        <Button
          icon="addToStage"
          size="small"
          ariaLabel={t("stage.addToStage")}
          title={t("stage.addToStage")}
          onClick={handleAddCharacter}
          disabled={!canAddCharacter}
        />
        <Button
          icon="removeFromStage"
          size="small"
          ariaLabel={t("stage.removeFromStage")}
          title={t("stage.removeFromStage")}
          onClick={handleRemoveFromStage}
          disabled={!canDeleteCharacter}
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
          icon="new"
          size="small"
          customClassNames={[styles.createAction]}
          ariaLabel={t("stage.createCharacter")}
          title={t("stage.createCharacter")}
          onClick={() => setDialog({ mode: "create", kind: "character" })}
        />
      </div>
      <div className={styles.details}>
        <div className={styles.detailsTitle}>{t("panels.details")}</div>
        <div>{characterDetails ?? t("panels.nothingSelected")}</div>
        {detailsMeta(characterDetailsEl)}
      </div>
    </div>
  );

  const propsContent: ReactNode = (
    <div className={styles.tabContent}>
      <Select items={propsItems} onSelect={handlePropClick} />
      <div className={styles.actions}>
        <Button
          icon="addToStage"
          size="small"
          ariaLabel={t("stage.addToStage")}
          title={t("stage.addToStage")}
          onClick={handleAddPropToStage}
          disabled={!canAddProp}
        />
        <Button
          icon="removeFromStage"
          size="small"
          ariaLabel={t("stage.removeFromStage")}
          title={t("stage.removeFromStage")}
          onClick={handleRemoveFromStage}
          disabled={!canDeleteProp}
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
          icon="new"
          size="small"
          customClassNames={[styles.createAction]}
          ariaLabel={t("stage.createProp")}
          title={t("stage.createProp")}
          onClick={() => setDialog({ mode: "create", kind: "prop" })}
        />
      </div>
      <div className={styles.details}>
        <div className={styles.detailsTitle}>{t("panels.details")}</div>
        <div>{propDetails ?? t("panels.nothingSelected")}</div>
        {detailsMeta(propDetailsEl)}
      </div>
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
          <Tabs
            key={tab}
            activeTab={tab === "characters" ? 0 : 1}
            onTabChange={(i) => setTab(i === 0 ? "characters" : "props")}
            tabs={[
              { name: t("panels.charactersTab"), ContentComponent: charactersContent },
              { name: t("panels.propsTab"), ContentComponent: propsContent },
            ]}
          />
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
