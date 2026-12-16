import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@clerk/react";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import WaveformAnalyser from "../../components/waveform-analyser.component";
import { createTtsPlayer, pickDeviceVoice, type TtsPlayableLine } from "./tts.lib";
import styles from "./memorize-tab.module.css";

interface MemorizePlayerBarProps {
  uri: string;
  lines: TtsPlayableLine[];
  onClose: () => void;
  /** reports the id of the line currently being read (scroll-follow, #326) */
  onCurrentLine?: (lineId: string | null) => void;
}

/**
 * Memorization playback bar (#326): plays the speakable lines in order with
 * the TTS player (cloud clips when ready, on-device speech as fallback),
 * with a real-time waveform while playing.
 */
export function MemorizePlayerBar(props: MemorizePlayerBarProps) {
  const { t, i18n } = useTranslation("settings");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { getToken } = useAuth();
  const prefsQuery = useQuery(trpc.tts.getPreferences.queryOptions());

  const [currentIndex, setCurrentIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioEl, setAudioEl] = useState<HTMLAudioElement | null>(null);

  const playerRef = useRef<ReturnType<typeof createTtsPlayer> | null>(null);
  if (!playerRef.current) {
    const apiUrl = import.meta.env.VITE_MARIVO_TRPC_API_URL as string;
    playerRef.current = createTtsPlayer(
      props.lines,
      {
        engine: prefsQuery.data?.preferences.engine ?? "cloud",
        rate: prefsQuery.data?.preferences.rate ?? 1,
        getCloudUrl: async (lineId) => {
          const res = await queryClient.fetchQuery(
            trpc.tts.lineAudio.queryOptions({ uri: props.uri, lineId }),
          );
          if (!res.url) return null;
          // fetch the mp3 ourselves and play a blob URL: an <audio src> cannot
          // send Clerk's Authorization header, so /tts-audio would 401; a blob
          // URL is same-origin, which also lets the Web Audio analyser read it
          const token = await getToken();
          const resp = await fetch(`${apiUrl}${res.url}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (!resp.ok) return null;
          return URL.createObjectURL(await resp.blob());
        },
        createAudio: (url) => new Audio(url),
        synth: window.speechSynthesis,
        createUtterance: (text) => new SpeechSynthesisUtterance(text),
        resolveVoice: (name) => pickDeviceVoice(window.speechSynthesis, i18n.language, name),
      },
      {
        onLineStart: (i) => {
          setCurrentIndex(i);
          props.onCurrentLine?.(props.lines[i]?.id ?? null);
        },
        onStateChange: (s) => setPlaying(s.playing),
        onFinished: () => setPlaying(false),
        onAudioElement: (a) => setAudioEl(a as HTMLAudioElement | null),
      },
    );
  }
  const player = playerRef.current;

  // start playing on mount — in an effect: play() synchronously fires
  // onStateChange/onLineStart (setState), which must not run during render
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    player.play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentLine = props.lines[currentIndex];
  // own lines (spoken=false) are "say it yourself" pauses: highlight them
  const currentIsYours = currentLine?.spoken === false;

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
      <WaveformAnalyser audioElement={audioEl} active={playing} />
      <span
        className={
          currentIsYours ? `${styles.currentLine} ${styles.lineToSay}` : styles.currentLine
        }
        data-testid="memorize-current-line"
      >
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
