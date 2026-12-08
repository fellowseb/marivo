import { useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import { formatMsAsSeconds } from "./blocking-timeline.lib";
import styles from "./blocking-playback-panel.module.css";

interface BlockingPlaybackPanelProps {
  playing: boolean;
  /** current playhead position in ms */
  playheadMs: number;
  onPlayPause: () => void;
  onStop: () => void;
  onPreviousLine: () => void;
  onNextLine: () => void;
  /** seek to an exact timestamp (ms) — used by the editable timestamp field */
  onSeek?: (ms: number) => void;
  /** current timeline resolution, in px per ms */
  pxPerMs: number;
  /** selectable resolutions (px per ms), zoomed out -> zoomed in */
  zoomLevels: readonly number[];
  onZoomChange: (pxPerMs: number) => void;
  /** speech rate (words per minute) deriving wpm line-cue durations (#211) */
  wpm: number;
  onWpmChange: (wpm: number) => void;
  /** playback speed multiplier (#211) */
  playbackSpeed: number;
  playbackSpeeds: readonly number[];
  onPlaybackSpeedChange: (speed: number) => void;
  /** default timingSource applied to new line cues (#211) */
  timingSource: "wpm" | "manual";
  onTimingSourceChange: (source: "wpm" | "manual") => void;
  /** number of line cues still on wpm timing (enables "apply to all") */
  wpmCueCount: number;
  onApplyTimingSourceToAll: () => void;
  /** disabled in movement-cue edit mode (#249) */
  disabled?: boolean;
  onClose?: () => void;
  /** docked mode: collapsed state + toggle (cross collapses instead of closing) */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** set on the Panel header, used as drag handle by floating panels */
  headerRef?: Ref<HTMLDivElement>;
}

/**
 * Playback panel: one row of icon-only controls (tooltipped), play/pause shows
 * a pushed state; below, the timestamp at centisecond precision, editable to
 * seek super precisely; and the timeline resolution (zoom) selector (#249).
 */
export function BlockingPlaybackPanel(props: BlockingPlaybackPanelProps) {
  const { t } = useTranslation("blocking");
  const playLabel = props.playing ? t("controls.pause") : t("controls.play");
  const stopLabel = t("controls.stop");
  const previousLineLabel = t("controls.previousLine");
  const nextLineLabel = t("controls.nextLine");
  // timestamp at centisecond (1/100th of a second) precision; while editing,
  // the raw typed text is shown and committed (as ms) on blur / Enter
  const [editing, setEditing] = useState<string | null>(null);
  const secondsDisplay = formatMsAsSeconds(props.playheadMs);
  const commitSeek = (raw: string) => {
    const v = parseFloat(raw);
    if (!Number.isNaN(v) && props.onSeek) {
      props.onSeek(Math.max(0, Math.round(v * 1000)));
    }
  };
  const msPerPx = (px: number) => {
    const ms = 1 / px;
    return Number.isInteger(ms) ? String(ms) : ms.toFixed(2);
  };
  return (
    <Panel
      title={t("panels.playback")}
      icon="voiceRecording"
      closeLabel={t("panels.closePanel")}
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
      collapseLabel={t("panels.collapsePanel")}
      expandLabel={t("panels.expandPanel")}
    >
      <div className={styles.controls}>
        <Button
          icon="play"
          ariaLabel={playLabel}
          title={playLabel}
          active={props.playing}
          disabled={props.disabled}
          onClick={props.onPlayPause}
        />
        <Button
          icon="stop"
          ariaLabel={stopLabel}
          title={stopLabel}
          disabled={props.disabled}
          onClick={props.onStop}
        />
        <Button
          icon="skipBack"
          ariaLabel={previousLineLabel}
          title={previousLineLabel}
          disabled={props.disabled}
          onClick={props.onPreviousLine}
        />
        <Button
          icon="skipForward"
          ariaLabel={nextLineLabel}
          title={nextLineLabel}
          disabled={props.disabled}
          onClick={props.onNextLine}
        />
      </div>
      <div className={styles.timestamp}>
        <label className={styles.timestampLabel} htmlFor="playback-timestamp">
          {t("controls.timestamp")}
        </label>
        <input
          id="playback-timestamp"
          className={styles.timestampInput}
          type="number"
          step="0.01"
          min={0}
          disabled={props.disabled}
          aria-label={t("controls.timestampInput")}
          value={editing ?? secondsDisplay}
          onFocus={() => setEditing(secondsDisplay)}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={() => {
            if (editing !== null) commitSeek(editing);
            setEditing(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitSeek(editing ?? secondsDisplay);
              setEditing(null);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <span className={styles.timestampUnit}>s</span>
      </div>
      <div className={styles.zoom}>
        <label className={styles.zoomLabel} htmlFor="playback-resolution">
          {t("controls.resolution")}
        </label>
        <select
          id="playback-resolution"
          className={styles.zoomSelect}
          disabled={props.disabled}
          aria-label={t("controls.resolution")}
          value={props.pxPerMs}
          onChange={(e) => props.onZoomChange(Number(e.target.value))}
        >
          {props.zoomLevels.map((px) => (
            <option key={px} value={px}>
              {t("controls.msPerPx", { ms: msPerPx(px) })}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.zoom}>
        <label className={styles.zoomLabel} htmlFor="playback-wpm">
          {t("controls.wpm")}
        </label>
        <input
          id="playback-wpm"
          className={styles.timestampInput}
          type="number"
          min={20}
          max={600}
          step={5}
          disabled={props.disabled}
          aria-label={t("controls.wpmInput")}
          value={props.wpm}
          onChange={(e) => props.onWpmChange(Number(e.target.value) || props.wpm)}
        />
        <span className={styles.timestampUnit}>{t("controls.wpmUnit")}</span>
        <label className={styles.zoomLabel} htmlFor="playback-speed">
          {t("controls.speed")}
        </label>
        <select
          id="playback-speed"
          className={styles.zoomSelect}
          disabled={props.disabled}
          aria-label={t("controls.speed")}
          value={props.playbackSpeed}
          onChange={(e) => props.onPlaybackSpeedChange(Number(e.target.value))}
        >
          {props.playbackSpeeds.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>
      <div className={styles.zoom}>
        <label className={styles.zoomLabel} htmlFor="playback-timing-source">
          {t("controls.timingSource")}
        </label>
        <select
          id="playback-timing-source"
          className={styles.zoomSelect}
          disabled={props.disabled}
          aria-label={t("controls.timingSource")}
          value={props.timingSource}
          onChange={(e) =>
            props.onTimingSourceChange(e.target.value === "manual" ? "manual" : "wpm")
          }
        >
          <option value="wpm">{t("controls.timingWpm")}</option>
          <option value="manual">{t("controls.timingManual")}</option>
        </select>
        {props.wpmCueCount > 0 ? (
          <button
            type="button"
            className={styles.applyAll}
            disabled={props.disabled}
            title={t("controls.applyTimingToAll", { count: props.wpmCueCount })}
            onClick={props.onApplyTimingSourceToAll}
          >
            {t("controls.applyTimingToAll", { count: props.wpmCueCount })}
          </button>
        ) : null}
      </div>
    </Panel>
  );
}

export default BlockingPlaybackPanel;
