import { useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import Panel from "../../components/panel.component";
import styles from "./blocking-playback-panel.module.css";

interface BlockingPlaybackPanelProps {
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
 * Playback panel: timeline resolution (zoom) selector plus a collapsible
 * details section (wpm, playback speed) (#249). Transport controls and the
 * editable timestamp live in the timeline overlay (#312).
 */
export function BlockingPlaybackPanel(props: BlockingPlaybackPanelProps) {
  const { t } = useTranslation("blocking");
  const [detailsCollapsed, setDetailsCollapsed] = useState(true);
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
      <div className={styles.detailsSection}>
        <button
          type="button"
          className={styles.detailsToggle}
          aria-expanded={!detailsCollapsed}
          aria-controls="playback-details"
          onClick={() => setDetailsCollapsed((c) => !c)}
        >
          <span className={styles.detailsChevron}>{detailsCollapsed ? "▸" : "▾"}</span>
          {t("panels.details")}
        </button>
        {!detailsCollapsed ? (
          <div id="playback-details" className={styles.detailsBody}>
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
            </div>
            <div className={styles.zoom}>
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
          </div>
        ) : null}
      </div>
    </Panel>
  );
}

export default BlockingPlaybackPanel;
