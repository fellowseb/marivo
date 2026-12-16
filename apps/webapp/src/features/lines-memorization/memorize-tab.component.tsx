import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { useScriptContext } from "../script/script.context";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import Script from "../script/script.component";
import MemorizeCommands from "./memorize-commands.component";
import PreparingAudio from "./preparing-audio.component";
import MemorizePlayerBar from "./memorize-player.component";
import type { TtsPlayableLine } from "./tts.lib";
import styles from "./memorize-tab.module.css";

type SessionState = "idle" | "preparing" | "playing";

function MemorizeTab() {
  const scriptContext = useScriptContext();
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const [session, setSession] = useState<SessionState>("idle");

  // speakable lines: non-heading lines with a current text
  const lines = useMemo<TtsPlayableLine[]>(() => {
    const out: TtsPlayableLine[] = [];
    for (const id of scriptContext.linesOrder) {
      const line = scriptContext.lines.get(id);
      const content = scriptContext.lineContents.get(id);
      if (!line || line.type === "heading" || !content || content.deleted) continue;
      const text = "text" in content ? content.text.trim() : "";
      if (text) out.push({ id, text });
    }
    return out;
  }, [scriptContext]);

  return (
    <div className={styles.container}>
      <Script scriptContext={scriptContext} isEditable={false} />
      {session === "playing" ? (
        <MemorizePlayerBar uri={uri} lines={lines} onClose={() => setSession("idle")} />
      ) : (
        <div className={styles.modalContainer}>
          {session === "preparing" ? (
            <PreparingAudio
              uri={uri}
              onReady={() => setSession("playing")}
              onCancel={() => setSession("idle")}
            />
          ) : (
            <MemorizeCommands onStart={() => setSession("preparing")} />
          )}
        </div>
      )}
    </div>
  );
}

export default MemorizeTab;
