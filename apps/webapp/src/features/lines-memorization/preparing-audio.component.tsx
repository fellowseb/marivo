import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import DotsLoader from "../../components/dots-loader.component";
import styles from "./memorize-tab.module.css";

interface PreparingAudioProps {
  uri: string;
  onReady: () => void;
  onCancel: () => void;
}

/**
 * "Preparing audio… X/Y" state before a memorization session (#326): polls the
 * play's TTS render progress; auto-starts when all lines are ready, with a
 * "start anyway" escape hatch (unrendered lines fall back to device speech).
 */
export function PreparingAudio(props: PreparingAudioProps) {
  const { t } = useTranslation("settings");
  const trpc = useTRPC();
  const progressQuery = useQuery(
    trpc.tts.progress.queryOptions({ uri: props.uri }, { refetchInterval: 2000 }),
  );
  const { totalLines, readyLines } = progressQuery.data?.progress ?? {
    totalLines: 0,
    readyLines: 0,
    failedLines: 0,
  };
  const ready = totalLines > 0 && readyLines >= totalLines;

  useEffect(() => {
    if (ready) props.onReady();
  }, [ready, props.onReady]);

  return (
    <div className={styles.preparing} data-testid="preparing-audio">
      <DotsLoader size="xlarge" />
      <p>{t("memorize.preparing", { ready: readyLines, total: totalLines })}</p>
      <div className={styles.preparingActions}>
        <Button variant="normal" icon="play" onClick={props.onReady}>
          {t("memorize.startAnyway")}
        </Button>
        <Button variant="discrete" icon="close" onClick={props.onCancel}>
          {t("memorize.cancel")}
        </Button>
      </div>
    </div>
  );
}

export default PreparingAudio;
