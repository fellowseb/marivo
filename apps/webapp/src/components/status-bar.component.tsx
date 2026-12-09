import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import Icon, { type IconValue } from "./icon.component";
import { useStatusBar, type StatusBarSaveState } from "./status-bar.context";
import styles from "./status-bar.module.css";

type StatusKey = "statusSaved" | "statusUnsaved" | "statusSaving" | "statusError";

const STATUS_ICON: Record<StatusKey, IconValue> = {
  statusSaved: "statusSaved",
  statusUnsaved: "statusUnsaved",
  statusSaving: "statusSaving",
  statusError: "statusError",
};

export function statusKeyOf(saveState: StatusBarSaveState): StatusKey {
  if (saveState.saveError) return "statusError";
  if (saveState.saving) return "statusSaving";
  if (saveState.unsaved) return "statusUnsaved";
  return "statusSaved";
}

/** Full date + time as DD/MM/YY HH:MM:SS (locale-independent, #290). */
export function formatSaveTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${p(d.getDate())}/${p(d.getMonth() + 1)}/${p(d.getFullYear() % 100)} ` +
    `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  );
}

export interface StatusBarViewProps {
  saveState: StatusBarSaveState;
  /** left-side slot (e.g. the current Blocking mode) */
  modeLabel?: ReactNode;
}

/**
 * Generic status bar (#290): optional label on the left (e.g. the Blocking
 * mode), and on the right the "Last saved at HH:MM:SS" time always visible,
 * followed by a status (All saved / Unsaved changes / Saving / Failed
 * saving) with a small greyscale icon. The status block has a reserved
 * min-width so switching status doesn't cause layout jumps. Presentational —
 * the connected default export reads the StatusBarContext.
 */
export function StatusBarView(props: StatusBarViewProps) {
  const { t } = useTranslation("common");
  const { saveState, modeLabel } = props;
  const statusKey = statusKeyOf(saveState);
  return (
    <div className={styles.bar} role="status">
      {modeLabel ? <span className={styles.mode}>{modeLabel}</span> : null}
      <span className={styles.saveState}>
        <span
          className={styles.status}
          role="img"
          aria-label={t(`statusBar.${statusKey}`)}
          title={
            saveState.saveError
              ? t("statusBar.saveError", { message: saveState.saveError })
              : t(`statusBar.${statusKey}`)
          }
        >
          <Icon
            value={STATUS_ICON[statusKey]}
            size="small"
            mode="primary"
            customClassNames={[styles.statusIcon]}
          />
        </span>
        {saveState.lastSavedAt ? (
          <span className={styles.savedAt}>
            {t("statusBar.savedAt", { time: formatSaveTime(saveState.lastSavedAt) })}
          </span>
        ) : null}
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
