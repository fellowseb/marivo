import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";
import styles from "./blocking-playback-panel.module.css";

interface BlockingPlaybackPanelProps {
  playing: boolean;
  /** current playhead position in ms */
  playheadMs: number;
  onPlayPause: () => void;
  onStop: () => void;
  onJumpToLine: () => void;
  /** disabled in movement-cue edit mode (#249) */
  disabled?: boolean;
  onClose?: () => void;
}

/** Playback panel: one row of icon-only controls (tooltipped), play/pause shows a pushed state. */
export function BlockingPlaybackPanel(props: BlockingPlaybackPanelProps) {
  const { t } = useTranslation("blocking");
  const playLabel = props.playing ? t("controls.pause") : t("controls.play");
  const stopLabel = t("controls.stop");
  const jumpLabel = t("controls.jumpToLine");
  // second precision is enough for the timestamp
  const seconds = Math.round(props.playheadMs / 1000);
  return (
    <Panel
      title={t("panels.playback")}
      icon="voiceRecording"
      closeLabel={t("panels.closePanel")}
      onClose={props.onClose}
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
          ariaLabel={jumpLabel}
          title={jumpLabel}
          disabled={props.disabled}
          onClick={props.onJumpToLine}
        />
      </div>
      <div className={styles.timestamp}>{t("controls.timestamp", { seconds })}</div>
    </Panel>
  );
}

export default BlockingPlaybackPanel;
