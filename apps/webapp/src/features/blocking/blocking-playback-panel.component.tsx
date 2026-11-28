import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Panel from "../../components/panel.component";

interface BlockingPlaybackPanelProps {
  playing: boolean;
  onPlayPause: () => void;
  onStop: () => void;
  onJumpToLine: () => void;
  onClose?: () => void;
}

/** Playback panel: play/pause, stop, jump-to-current-line controls. */
export function BlockingPlaybackPanel(props: BlockingPlaybackPanelProps) {
  const { t } = useTranslation("blocking");
  return (
    <Panel title={t("panels.playback")} icon="voiceRecording" onClose={props.onClose}>
      <Button onClick={props.onPlayPause} icon="next">
        {props.playing ? t("controls.pause") : t("controls.play")}
      </Button>
      <Button onClick={props.onStop}>{t("controls.stop")}</Button>
      <Button onClick={props.onJumpToLine}>{t("controls.jumpToLine")}</Button>
    </Panel>
  );
}

export default BlockingPlaybackPanel;
