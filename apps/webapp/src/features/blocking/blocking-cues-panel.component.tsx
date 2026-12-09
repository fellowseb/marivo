import { type Ref, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Combobox from "../../components/combobox.component";
import Icon from "../../components/icon.component";
import Panel from "../../components/panel.component";
import Select, { type SelectItem } from "../../components/select.component";
import type { Cue, Track } from "./blocking.models";
import { cuesAtTime, formatMsAsSeconds } from "./blocking-timeline.lib";
import styles from "./blocking-cues-panel.module.css";

interface BlockingCuesPanelProps {
  /** movement tracks (one per stage element) */
  movementTracks: Track[];
  /** derived line-audio tracks (one per speaking character); editing a line cue flips it to manual timing (#211) */
  lineTracks: Track[];
  /** stage elements on which a movement cue can be added */
  stageElements: { id: string; label: string }[];
  /** current playhead position in ms */
  playheadMs: number;
  /** snap grid in ms (adapted to the zoom): step of the from/to fields, in s */
  gridMs: number;
  selectedCueId: string | null;
  onSelectCue: (cueId: string | null) => void;
  onAddMovement: (elementId: string) => void;
  /** from/to edits from the inspector (ms) */
  onCueRangeChange: (cueId: string, range: { startMs?: number; endMs?: number }) => void;
  /** delete the selected cue */
  onDeleteCue: (cueId: string) => void;
  /** restore a manual lineAudio cue to its computed (wpm) length (#211) */
  onRestoreTiming: (cueId: string) => void;
  /** live range of the cue being dragged on the canvas (mirrored here) */
  dragPreview?: { cueId: string; startMs: number; durationMs: number } | null;
  /** pin following cues when editing from/to (gap absorbs instead of shifting) */
  pinFollowers?: boolean;
  onPinFollowersChange?: (pin: boolean) => void;
  /** disable Add (e.g. playback mode, #293) */
  disabled?: boolean;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * Cues panel (#249): lists all cues active at the current playhead (any
 * track — not tied to the stage selection anymore), each with its cue-kind
 * icon. Below the list, a combobox picks the stage element for which a new
 * movement cue is added at the playhead via the Add button. Shows the
 * selected cue's properties (type, from, to) as editable fields.
 */
export function BlockingCuesPanel(props: BlockingCuesPanelProps) {
  const { t } = useTranslation("blocking");
  const allTracks = [...props.lineTracks, ...props.movementTracks];
  const activeCues = cuesAtTime(allTracks, props.playheadMs);
  const trackOf = (cue: Cue) => allTracks.find((tr) => tr.id === cue.trackId);
  const selectedCue = allTracks.flatMap((tr) => tr.cues).find((c) => c.id === props.selectedCueId);
  const selectedManualLine =
    selectedCue?.kind === "lineAudio" && selectedCue.timingSource === "manual";
  // while the selected cue is being dragged on the canvas, mirror the live range
  const preview =
    props.dragPreview && selectedCue && props.dragPreview.cueId === selectedCue.id
      ? props.dragPreview
      : null;
  const shownStartMs = preview?.startMs ?? selectedCue?.startMs ?? 0;
  const shownDurationMs = preview?.durationMs ?? selectedCue?.durationMs ?? 0;

  // elements that can receive a new movement cue at the playhead: those
  // without an active cue of theirs at the current timestamp
  const addable = props.stageElements.filter(
    (el) => !activeCues.some((c) => trackOf(c)?.subjectId === el.id),
  );
  const [addTargetId, setAddTargetId] = useState<string | null>(null);
  const addTarget =
    addTargetId && addable.some((el) => el.id === addTargetId)
      ? addTargetId
      : (addable[0]?.id ?? null);
  const addOptions = addable.map((el) => ({
    id: el.id,
    label: el.label,
    prefix: <Icon value="cueMovement" size="small" mode="primary" />,
  }));

  const items: SelectItem[] = activeCues.map((cue) => {
    const track = trackOf(cue);
    return {
      id: cue.id,
      selected: cue.id === props.selectedCueId,
      prefix: (
        <Icon
          value={cue.kind === "lineAudio" ? "cueLine" : "cueMovement"}
          size="small"
          mode="primary"
        />
      ),
      label: track?.label ?? cue.trackId,
      suffix: (
        <span className={styles.itemSuffix}>
          <span className={styles.cueRange}>
            {t("cues.range", {
              from: formatMsAsSeconds(cue.startMs),
              to: formatMsAsSeconds(cue.startMs + cue.durationMs),
            })}
          </span>
          {cue.kind !== "lineAudio" ? (
            <span
              role="button"
              tabIndex={-1}
              className={styles.rowDelete}
              aria-label={t("cues.delete")}
              title={t("cues.delete")}
              onClick={(e) => {
                e.stopPropagation();
                props.onDeleteCue(cue.id);
              }}
            >
              <Icon value="delete" size="small" mode="primary" />
            </span>
          ) : null}
        </span>
      ),
    };
  });

  return (
    <Panel
      title={t("panels.cues")}
      icon="planning"
      closeLabel={t("panels.closePanel")}
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
      collapseLabel={t("panels.collapsePanel")}
      expandLabel={t("panels.expandPanel")}
    >
      <div className={styles.body}>
        <Select
          items={items}
          ariaLabel={t("panels.cues")}
          onSelect={(id) => props.onSelectCue(id === props.selectedCueId ? null : id)}
        />
        {activeCues.length === 0 ? <div className={styles.empty}>{t("cues.empty")}</div> : null}
        <div className={styles.addRow}>
          <div className={styles.addCombo}>
            <Combobox
              options={addOptions}
              value={addTarget}
              onChange={setAddTargetId}
              ariaLabel={t("cues.addFor")}
              placeholder={addable.length > 0 ? t("cues.addFor") : t("cues.noAddable")}
            />
          </div>
          <Button
            size="small"
            icon="new"
            ariaLabel={t("cues.add")}
            title={t("cues.add")}
            disabled={!addTarget || props.disabled}
            onClick={() => addTarget && props.onAddMovement(addTarget)}
          >
            {t("cues.add")}
          </Button>
        </div>
        {selectedCue ? (
          <div className={styles.props}>
            <div className={styles.propsTable}>
              <span className={styles.propLabel}>{t("cues.type")}</span>
              <span className={styles.propValue}>{t(`tracks.${selectedCue.kind}`)}</span>
              {selectedCue.kind === "lineAudio" ? (
                <>
                  <span className={styles.propLabel}>{t("cues.timing")}</span>
                  <span className={`${styles.propValue} ${styles.timingValue}`}>
                    {t(
                      selectedCue.timingSource === "manual"
                        ? "cues.timingManual"
                        : selectedCue.timingSource === "audio"
                          ? "cues.timingAutoAudio"
                          : "cues.timingAutoWpm",
                    )}
                    {selectedManualLine ? (
                      <Button
                        size="small"
                        icon="undo"
                        ariaLabel={t("cues.restoreAuto")}
                        title={t("cues.restoreAuto")}
                        onClick={() => props.onRestoreTiming(selectedCue.id)}
                      />
                    ) : null}
                  </span>
                </>
              ) : null}
              <span className={styles.propLabel}>{t("cues.from")}</span>
              <input
                type="number"
                min={0}
                step={props.gridMs / 1000}
                aria-label={t("cues.from")}
                value={formatMsAsSeconds(shownStartMs)}
                onChange={(e) =>
                  props.onCueRangeChange(
                    selectedCue.id,
                    { startMs: Math.round((Number(e.target.value) || 0) * 1000) },
                    props.pinFollowers,
                  )
                }
              />
              <span className={styles.propLabel}>{t("cues.to")}</span>
              <input
                type="number"
                min={0}
                step={props.gridMs / 1000}
                aria-label={t("cues.to")}
                value={formatMsAsSeconds(shownStartMs + shownDurationMs)}
                onChange={(e) =>
                  props.onCueRangeChange(
                    selectedCue.id,
                    { endMs: Math.round((Number(e.target.value) || 0) * 1000) },
                    props.pinFollowers,
                  )
                }
              />
              <span className={styles.propLabel}>{t("cues.duration")}</span>
              <span className={styles.propValue}>{formatMsAsSeconds(shownDurationMs)} s</span>
              {selectedCue.kind === "lineAudio" ? (
                <>
                  <span className={styles.propLabel}>{t("cues.pinFollowers")}</span>
                  <input
                    type="checkbox"
                    aria-label={t("cues.pinFollowers")}
                    checked={props.pinFollowers ?? false}
                    onChange={(e) => props.onPinFollowersChange?.(e.target.checked)}
                  />
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export default BlockingCuesPanel;
