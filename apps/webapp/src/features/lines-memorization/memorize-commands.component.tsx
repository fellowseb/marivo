import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import DotsLoader from "../../components/dots-loader.component";
import Select from "../../components/select.component";
import {
  defaultMemorizeOptions,
  selectMemorizeLines,
  type MemorizeLineInput,
  type MemorizeOptions,
  type OutlineEntry,
} from "./memorize-options.lib";
import styles from "./memorize-commands.module.css";

interface MemorizeCommandsProps {
  uri: string;
  characters: { [id: string]: string };
  outline: OutlineEntry[];
  /** all script lines in order, to know whether the selection has any line */
  linesInOrder: MemorizeLineInput[];
  onStart: (options: MemorizeOptions) => void;
}

/**
 * "Start session" dialog of the Memorization tab (issue 326). The session
 * focuses on one character at a time; parts are multi-select. Start is
 * enabled only once no TTS clip is pending anymore — failed clips are read
 * with the device fallback, so they count as settled (otherwise a single
 * moderated line would block the session at 97% forever).
 */
function MemorizeCommands(props: MemorizeCommandsProps) {
  const { t } = useTranslation("settings");
  const trpc = useTRPC();
  const progressQuery = useQuery(
    trpc.tts.progress.queryOptions({ uri: props.uri }, { refetchInterval: 2000 }),
  );
  const { totalLines, readyLines, pendingLines, failedLines } = progressQuery.data?.progress ?? {
    totalLines: 0,
    readyLines: 0,
    pendingLines: 0,
    failedLines: 0,
  };
  const settled = readyLines + failedLines;
  const ttsReady = totalLines > 0 && pendingLines === 0 && settled >= totalLines;
  const percent = totalLines > 0 ? Math.floor((settled / totalLines) * 100) : 0;

  const characterEntries = Object.entries(props.characters);
  const [options, setOptions] = useState<MemorizeOptions>(() =>
    defaultMemorizeOptions(props.outline, characterEntries[0]?.[0] ?? ""),
  );
  const set = (patch: Partial<MemorizeOptions>) => setOptions((prev) => ({ ...prev, ...patch }));

  // the current options must select at least one line, otherwise the session
  // would start on an empty list and the player would look dead
  const playableCount = selectMemorizeLines(props.linesInOrder, props.outline, options).length;
  const ready = ttsReady && playableCount > 0;

  const togglePart = (lineId: string) => {
    setOptions((prev) => ({
      ...prev,
      selectedPartIds: prev.selectedPartIds.includes(lineId)
        ? prev.selectedPartIds.filter((id) => id !== lineId)
        : [...prev.selectedPartIds, lineId],
    }));
  };

  return (
    <Dialog
      inline
      title={t("memorize.title")}
      actions={
        <Button icon="accept" onClick={() => props.onStart(options)} disabled={!ready}>
          {ready ? (
            t("memorize.start")
          ) : (
            <>
              <DotsLoader size="small" /> {t("memorize.preparing", { percent })}
            </>
          )}
        </Button>
      }
    >
      <div className={styles.playOptions}>
        <div className={styles.playOptionsLine}>
          <label className={styles.optionsLabel} htmlFor="memorize-character">
            {t("memorize.character")}
          </label>
          <select
            id="memorize-character"
            className={styles.selectList}
            aria-label={t("memorize.character")}
            value={options.characterId}
            onChange={(e) => set({ characterId: e.target.value })}
          >
            {characterEntries.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.playOptionsLine}>
          <span className={styles.optionsLabel}>{t("memorize.parts")}</span>
          <Select
            className={styles.selectList}
            ariaLabel={t("memorize.parts")}
            multiple
            rows={Math.min(props.outline.length, 5)}
            items={props.outline.map((entry) => ({
              id: entry.lineId,
              label: entry.heading,
              selected: options.selectedPartIds.includes(entry.lineId),
              prefix: (
                <span style={{ display: "inline-block", width: `${entry.headingLevel * 12}px` }} />
              ),
            }))}
            onSelect={togglePart}
          />
        </div>
        <div className={styles.playOptionsLine}>
          <label htmlFor="memorize-only-cue">{t("memorize.onlyCueLines")}</label>
          <input
            id="memorize-only-cue"
            type="checkbox"
            checked={options.onlyCueLines}
            onChange={(e) => set({ onlyCueLines: e.target.checked })}
          />
        </div>
        <div className={styles.playOptionsLine}>
          <label htmlFor="memorize-randomize">{t("memorize.randomize")}</label>
          <input
            id="memorize-randomize"
            type="checkbox"
            checked={options.randomize}
            disabled={!options.onlyCueLines}
            onChange={(e) => set({ randomize: e.target.checked })}
          />
        </div>
        <div className={styles.playOptionsLine}>
          <label htmlFor="memorize-hide-my">{t("memorize.hideMyLines")}</label>
          <input
            id="memorize-hide-my"
            type="checkbox"
            checked={options.hideMyLines}
            onChange={(e) => set({ hideMyLines: e.target.checked })}
          />
        </div>
      </div>
      {playableCount === 0 ? <span className={styles.noLines}>{t("memorize.noLines")}</span> : null}
    </Dialog>
  );
}

export default MemorizeCommands;
