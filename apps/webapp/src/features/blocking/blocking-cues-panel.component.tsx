import { type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import type { Cue, Track } from "./blocking.models";
import { cuesAtTime, formatMsAsSeconds } from "./blocking-timeline.lib";
import styles from "./blocking-cues-panel.module.css";

interface BlockingCuesPanelProps {
  /** movement tracks (one per stage element) */
  movementTracks: Track[];
  /** derived line-audio tracks (one per speaking character) — their cues get a timingSource toggle (#211) */
  lineTracks: Track[];
  /** current playhead position in ms */
  playheadMs: number;
  /** snap grid in ms (adapted to the zoom): step of the from/to fields, in s */
  gridMs: number;
  /** stage element currently selected: filters the list and enables Add */
  selectedElementId: string | null;
  selectedCueId: string | null;
  onSelectCue: (cueId: string | null) => void;
  onAddMovement: (elementId: string) => void;
  /** from/to edits from the inspector (ms) */
  onCueRangeChange: (cueId: string, range: { startMs?: number; endMs?: number }) => void;
  /** delete the selected cue */
  onDeleteCue: (cueId: string) => void;
  /** flip a lineAudio cue between wpm and manual timing (#211) */
  onToggleTimingSource: (cueId: string) => void;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * Cues panel (#249): lists the movement cues active at the current playhead
 * (only the selected stage item's cues when one is selected), lets the user
 * add a movement cue for the selected item, and shows the selected cue's
 * properties (type, from, to) as editable fields.
 */
export function BlockingCuesPanel(props: BlockingCuesPanelProps) {
  const { t } = useTranslation("blocking");
  const allTracks = [...props.lineTracks, ...props.movementTracks];
  const activeCues = cuesAtTime(allTracks, props.playheadMs, props.selectedElementId ?? undefined);
  const trackOf = (cue: Cue) => allTracks.find((tr) => tr.id === cue.trackId);
  const selectedCue = allTracks.flatMap((tr) => tr.cues).find((c) => c.id === props.selectedCueId);
  const selectedIsLineAudio = selectedCue?.kind === "lineAudio";
  const selectedManual = selectedCue?.timingSource === "manual";
  // Add is possible when an item is selected on stage and has no cue at the
  // current timestamp
  const canAdd =
    props.selectedElementId !== null &&
    !activeCues.some((c) => trackOf(c)?.subjectId === props.selectedElementId);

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
        <div className={styles.addRow}>
          <Button
            size="small"
            icon="add"
            ariaLabel={t("cues.add")}
            title={t("cues.add")}
            disabled={!canAdd}
            onClick={() => props.selectedElementId && props.onAddMovement(props.selectedElementId)}
          >
            {t("cues.add")}
          </Button>
        </div>
        <ul className={styles.cueList} aria-label={t("panels.cues")}>
          {activeCues.length === 0 ? <li className={styles.empty}>{t("cues.empty")}</li> : null}
          {activeCues.map((cue) => {
            const track = trackOf(cue);
            return (
              <li
                key={cue.id}
                className={cue.id === props.selectedCueId ? styles.cueRowSelected : styles.cueRow}
              >
                <button
                  type="button"
                  className={styles.cueSelect}
                  aria-pressed={cue.id === props.selectedCueId}
                  onClick={() => props.onSelectCue(cue.id === props.selectedCueId ? null : cue.id)}
                >
                  <span className={styles.cueLabel}>{track?.label ?? cue.trackId}</span>
                  <span className={styles.cueRange}>
                    {t("cues.range", {
                      from: formatMsAsSeconds(cue.startMs),
                      to: formatMsAsSeconds(cue.startMs + cue.durationMs),
                    })}
                  </span>
                </button>
                <Button
                  size="small"
                  icon="delete"
                  ariaLabel={t("cues.delete")}
                  title={t("cues.delete")}
                  disabled={cue.kind === "lineAudio"}
                  onClick={() => props.onDeleteCue(cue.id)}
                />
              </li>
            );
          })}
        </ul>
        {selectedCue ? (
          <div className={styles.props}>
            <div className={styles.propsTable}>
              <span className={styles.propLabel}>{t("cues.type")}</span>
              <span className={styles.propValue}>{t(`tracks.${selectedCue.kind}`)}</span>
              {selectedIsLineAudio ? (
                <>
                  <span className={styles.propLabel}>{t("cues.timingSource")}</span>
                  <Button
                    size="small"
                    variant={selectedManual ? "standout" : "normal"}
                    ariaLabel={t(selectedManual ? "cues.timingManual" : "cues.timingWpm")}
                    title={t(selectedManual ? "cues.timingManual" : "cues.timingWpm")}
                    onClick={() => props.onToggleTimingSource(selectedCue.id)}
                  >
                    {t(selectedManual ? "cues.timingManual" : "cues.timingWpm")}
                  </Button>
                </>
              ) : null}
              <span className={styles.propLabel}>{t("cues.from")}</span>
              <input
                type="number"
                min={0}
                step={props.gridMs / 1000}
                disabled={!selectedCue.editable}
                aria-label={t("cues.from")}
                value={formatMsAsSeconds(selectedCue.startMs)}
                onChange={(e) =>
                  props.onCueRangeChange(selectedCue.id, {
                    startMs: Math.round((Number(e.target.value) || 0) * 1000),
                  })
                }
              />
              <span className={styles.propLabel}>{t("cues.to")}</span>
              <input
                type="number"
                min={0}
                step={props.gridMs / 1000}
                disabled={!selectedCue.editable}
                aria-label={t("cues.to")}
                value={formatMsAsSeconds(selectedCue.startMs + selectedCue.durationMs)}
                onChange={(e) =>
                  props.onCueRangeChange(selectedCue.id, {
                    endMs: Math.round((Number(e.target.value) || 0) * 1000),
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export default BlockingCuesPanel;
