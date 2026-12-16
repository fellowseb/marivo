import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import DotsLoader from "../../components/dots-loader.component";
import {
  defaultMemorizeOptions,
  type MemorizeOptions,
  type OutlineEntry,
} from "./memorize-options.lib";
import styles from "./memorize-commands.module.css";

interface MemorizeCommandsProps {
  uri: string;
  characters: { [id: string]: string };
  outline: OutlineEntry[];
  onStart: (options: MemorizeOptions) => void;
}

/**
 * "Start session" dialog of the Memorization tab (issue 326). Start is enabled
 * only once the play's TTS clips are all rendered (otherwise a loader shows);
 * the dialog overlays (and blurs) only the script area.
 */
function MemorizeCommands(props: MemorizeCommandsProps) {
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
  const percent = totalLines > 0 ? Math.floor((readyLines / totalLines) * 100) : 0;

  const [options, setOptions] = useState<MemorizeOptions>(() =>
    defaultMemorizeOptions(props.outline),
  );
  const set = (patch: Partial<MemorizeOptions>) => setOptions((prev) => ({ ...prev, ...patch }));

  const togglePart = (lineId: string) => {
    setOptions((prev) => ({
      ...prev,
      selectedPartIds: prev.selectedPartIds.includes(lineId)
        ? prev.selectedPartIds.filter((id) => id !== lineId)
        : [...prev.selectedPartIds, lineId],
    }));
  };

  const characterEntries = Object.entries(props.characters);

  return (
    <Dialog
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
          <label htmlFor="memorize-character">{t("memorize.character")}</label>
          <select
            id="memorize-character"
            value={options.characterId ?? ""}
            onChange={(e) => set({ characterId: e.target.value === "" ? null : e.target.value })}
          >
            <option value="">{t("memorize.allCharacters")}</option>
            {characterEntries.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.playOptionsLine}>
          <label>{t("memorize.parts")}</label>
          <div className={styles.partsList} data-testid="memorize-parts">
            {props.outline.map((entry) => (
              <label key={entry.lineId} className={styles.partItem}>
                <input
                  type="checkbox"
                  checked={options.selectedPartIds.includes(entry.lineId)}
                  onChange={() => togglePart(entry.lineId)}
                />
                <span style={{ paddingLeft: `${entry.headingLevel * 12}px` }}>{entry.heading}</span>
              </label>
            ))}
          </div>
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
            disabled={options.characterId == null}
            onChange={(e) => set({ hideMyLines: e.target.checked })}
          />
        </div>
      </div>
    </Dialog>
  );
}

export default MemorizeCommands;
