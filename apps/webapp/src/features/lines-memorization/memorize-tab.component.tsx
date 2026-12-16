import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { useScriptContext } from "../script/script.context";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import Script from "../script/script.component";
import MemorizeCommands from "./memorize-commands.component";
import MemorizePlayerBar from "./memorize-player.component";
import {
  selectMemorizeLines,
  hiddenLineIds,
  type MemorizeLineInput,
  type MemorizeOptions,
  type OutlineEntry,
} from "./memorize-options.lib";
import styles from "./memorize-tab.module.css";

function MemorizeTab() {
  const scriptContext = useScriptContext();
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const [session, setSession] = useState<"idle" | "playing">("idle");
  const [options, setOptions] = useState<MemorizeOptions | null>(null);

  // outline entries carry the heading's lineId at runtime, even though the
  // context type omits it (same cast as script.component.tsx)
  const outline = scriptContext.outline as unknown as OutlineEntry[];

  const linesInOrder = useMemo<MemorizeLineInput[]>(() => {
    const out: MemorizeLineInput[] = [];
    for (const id of scriptContext.linesOrder) {
      const line = scriptContext.lines.get(id);
      const content = scriptContext.lineContents.get(id);
      if (!line || !content || content.deleted) continue;
      out.push({
        id,
        type: line.type,
        text: "text" in content ? content.text : "",
        characters: "characters" in content ? content.characters : [],
      });
    }
    return out;
  }, [scriptContext]);

  const lines = useMemo(
    () => (options ? selectMemorizeLines(linesInOrder, outline, options) : []),
    [linesInOrder, outline, options],
  );
  const hiddenIds = useMemo(
    () => (options ? hiddenLineIds(linesInOrder, options) : new Set<string>()),
    [linesInOrder, options],
  );

  return (
    <div className={styles.container}>
      <Script
        scriptContext={scriptContext}
        isEditable={false}
        hiddenTextLineIds={session === "playing" ? hiddenIds : undefined}
      />
      {session === "playing" && options ? (
        <MemorizePlayerBar
          uri={uri}
          lines={lines}
          onClose={() => {
            setSession("idle");
            setOptions(null);
          }}
        />
      ) : (
        <div className={styles.modalContainer}>
          <MemorizeCommands
            uri={uri}
            characters={scriptContext.characters}
            outline={outline}
            onStart={(opts) => {
              setOptions(opts);
              setSession("playing");
            }}
          />
        </div>
      )}
    </div>
  );
}

export default MemorizeTab;
