import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import styles from "./blocking-playback-settings-dialog.module.css";

export interface BlockingPlaybackSettingsDialogProps {
  onClose: () => void;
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
}

/**
 * Playback settings modal, opened from the cog button of the timeline playback
 * overlay (#312): timeline resolution (zoom), speech rate (wpm) and playback
 * speed — the settings formerly in the Playback panel's details section.
 */
export function BlockingPlaybackSettingsDialog(props: BlockingPlaybackSettingsDialogProps) {
  const { t } = useTranslation("blocking");

  // ESC closes the dialog wherever the focus is
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [props.onClose]);

  const msPerPx = (px: number) => {
    const ms = 1 / px;
    return Number.isInteger(ms) ? String(ms) : ms.toFixed(2);
  };

  return (
    <Dialog
      title={t("controls.playbackSettings")}
      icon="settings"
      onBackdropClick={props.onClose}
      actions={<Button onClick={props.onClose}>{t("common:close")}</Button>}
    >
      <div className={styles.body}>
        <div className={styles.row}>
          <label className={styles.rowLabel} htmlFor="playback-resolution">
            {t("controls.resolution")}
          </label>
          <select
            id="playback-resolution"
            className={styles.select}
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
        <div className={styles.row}>
          <label className={styles.rowLabel} htmlFor="playback-wpm">
            {t("controls.wpm")}
          </label>
          <input
            id="playback-wpm"
            className={styles.input}
            type="number"
            min={20}
            max={600}
            step={5}
            disabled={props.disabled}
            aria-label={t("controls.wpmInput")}
            value={props.wpm}
            onChange={(e) => props.onWpmChange(Number(e.target.value) || props.wpm)}
          />
          <span className={styles.unit}>{t("controls.wpmUnit")}</span>
        </div>
        <div className={styles.row}>
          <label className={styles.rowLabel} htmlFor="playback-speed">
            {t("controls.speed")}
          </label>
          <select
            id="playback-speed"
            className={styles.select}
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
    </Dialog>
  );
}

export default BlockingPlaybackSettingsDialog;
