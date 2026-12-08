import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useStatusBar, type StatusBarSaveState } from "./status-bar.context";
import styles from "./status-bar.module.css";

export type StatusBarTone = "saved" | "saving" | "unsaved" | "error";

export function formatSaveTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export interface StatusBarViewProps {
  saveState: StatusBarSaveState;
  /** right-side slot (e.g. the current Blocking mode) */
  modeLabel?: ReactNode;
}

/**
 * Generic status bar (#290): optional label on the left (e.g. the Blocking
 * mode), save state on the right with a status dot. Always visible at the
 * bottom of Play pages. Presentational — the connected default export reads
 * the StatusBarContext.
 */
export function StatusBarView(props: StatusBarViewProps) {
  const { t } = useTranslation("common");
  const { saveState, modeLabel } = props;
  let text: string | null = null;
  let tone: StatusBarTone | null = null;
  if (saveState.saveError) {
    text = t("statusBar.saveError", { message: saveState.saveError });
    tone = "error";
  } else if (saveState.saving) {
    text = t("statusBar.saving");
    tone = "saving";
  } else if (saveState.unsaved) {
    text = t("statusBar.unsaved");
    tone = "unsaved";
  } else if (saveState.lastSavedAt) {
    text = t("statusBar.savedAt", { time: formatSaveTime(saveState.lastSavedAt) });
    tone = "saved";
  }
  return (
    <div className={styles.bar} role="status">
      {modeLabel ? <span className={styles.mode}>{modeLabel}</span> : null}
      <span className={styles.saveState}>
        {tone ? <span className={`${styles.dot} ${styles[tone]}`} aria-hidden /> : null}
        <span className={tone === "error" ? styles.errorText : undefined}>{text}</span>
      </span>
    </div>
  );
}

/** Status bar connected to the StatusBarContext (#290). */
export function StatusBar() {
  const { saveState, modeLabel } = useStatusBar();
  return <StatusBarView saveState={saveState} modeLabel={modeLabel} />;
}

export default StatusBar;
