import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { useScriptContext } from "../script/script.context";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import Script from "../script/script.component";
import { findLineContentForDisplay } from "../script/script.utils";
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
  const [currentLineId, setCurrentLineId] = useState<string | null>(null);

  // scroll-follow: keep the line being read centered in the script (#326)
  useEffect(() => {
    if (session !== "playing" || !currentLineId) return;
    document
      .getElementById(`script-line-${currentLineId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [currentLineId, session]);

  // outline entries carry the heading's lineId at runtime, even though the
  // context type omits it (same cast as script.component.tsx)
  const outline = scriptContext.outline as unknown as OutlineEntry[];

  const linesInOrder = useMemo<MemorizeLineInput[]>(() => {
    const out: MemorizeLineInput[] = [];
    for (const id of scriptContext.linesOrder) {
      const line = scriptContext.lines.get(id);
      if (!line) continue;
      // lineContents is keyed by CONTENT id: resolve the display content via
      // lineToContents (same as script.component does)
      const content = findLineContentForDisplay(
        line,
        scriptContext.lineContents,
        scriptContext.lineToContents,
      );
      if (!content || content.deleted) continue;
      out.push({
        id,
        type: line.type,
        text: "text" in content ? content.text : "",
        characters: "characters" in content ? content.characters : [],
        headingLevel: "headingLevel" in content ? content.headingLevel : undefined,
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
    // issue 325: the sheet scrolls inside its own container so the play page
    // never scrolls; .container/.scriptWrap keep their exact boxes (the modal
    // overlay blurs precisely the script area)
    <div className={styles.sheetScroll}>
      <div className={styles.container}>
        {/* scriptWrap shrink-wraps the 21cm script so the modalContainer overlay
          blurs exactly the script area, not the whole screen (issue 326) */}
        <div className={styles.scriptWrap}>
          <Script
            scriptContext={scriptContext}
            isEditable={false}
            hiddenTextLineIds={session === "playing" ? hiddenIds : undefined}
            currentLineId={session === "playing" ? currentLineId : null}
            highlightCurrentLine={session === "playing"}
          />
          {session !== "playing" && (
            <div className={styles.modalContainer}>
              <MemorizeCommands
                uri={uri}
                characters={scriptContext.characters}
                outline={outline}
                linesInOrder={linesInOrder}
                onStart={(opts) => {
                  setOptions(opts);
                  setSession("playing");
                }}
              />
            </div>
          )}
        </div>
        {session === "playing" && options ? (
          <MemorizePlayerBar
            uri={uri}
            lines={lines}
            onCurrentLine={setCurrentLineId}
            onClose={() => {
              setSession("idle");
              setOptions(null);
              setCurrentLineId(null);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

export default MemorizeTab;
