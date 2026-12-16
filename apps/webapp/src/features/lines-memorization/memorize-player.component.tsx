import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import { createTtsPlayer, pickDeviceVoice, type TtsPlayableLine } from "./tts.lib";
import styles from "./memorize-tab.module.css";

interface MemorizePlayerBarProps {
  uri: string;
  lines: TtsPlayableLine[];
  onClose: () => void;
}

/**
 * Memorization playback bar (#326): plays the speakable lines in order with
 * the TTS player (cloud clips when ready, on-device speech as fallback).
 */
export function MemorizePlayerBar(props: MemorizePlayerBarProps) {
  const { t, i18n } = useTranslation("settings");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const prefsQuery = useQuery(trpc.tts.getPreferences.queryOptions());

  const [currentIndex, setCurrentIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  const playerRef = useRef<ReturnType<typeof createTtsPlayer> | null>(null);
  if (!playerRef.current) {
    playerRef.current = createTtsPlayer(
      props.lines,
      {
        engine: prefsQuery.data?.preferences.engine ?? "cloud",
        rate: prefsQuery.data?.preferences.rate ?? 1,
        getCloudUrl: async (lineId) => {
          const res = await queryClient.fetchQuery(
            trpc.tts.lineAudio.queryOptions({ uri: props.uri, lineId }),
          );
          return res.url;
        },
        createAudio: (url) => new Audio(url),
        synth: window.speechSynthesis,
        createUtterance: (text) => new SpeechSynthesisUtterance(text),
        resolveVoice: (name) => pickDeviceVoice(window.speechSynthesis, i18n.language, name),
      },
      {
        onLineStart: (i) => setCurrentIndex(i),
        onStateChange: (s) => setPlaying(s.playing),
        onFinished: () => setPlaying(false),
      },
    );
  }
  const player = playerRef.current;

  // start playing on mount
  const startedRef = useRef(false);
  if (!startedRef.current) {
    startedRef.current = true;
    player.play();
  }

  const currentLine = props.lines[currentIndex];

  return (
    <div className={styles.playerBar} data-testid="memorize-player">
      <Button
        variant="discrete"
        icon="previous"
        ariaLabel={t("memorize.prevLine")}
        onClick={() => player.prev()}
      />
      <Button
        variant="normal"
        icon={playing ? "stop" : "play"}
        ariaLabel={playing ? t("memorize.pause") : t("memorize.play")}
        onClick={() => (playing ? player.pause() : player.play())}
      />
      <Button
        variant="discrete"
        icon="next"
        ariaLabel={t("memorize.nextLine")}
        onClick={() => player.next()}
      />
      <span className={styles.currentLine} data-testid="memorize-current-line">
        {currentLine?.text ?? ""}
      </span>
      <span className={styles.playerProgress}>
        {Math.min(currentIndex + 1, props.lines.length)}/{props.lines.length}
      </span>
      <Button
        variant="discrete"
        icon="close"
        ariaLabel={t("memorize.closePlayer")}
        onClick={() => {
          player.stop();
          props.onClose();
        }}
      />
    </div>
  );
}

export default MemorizePlayerBar;
