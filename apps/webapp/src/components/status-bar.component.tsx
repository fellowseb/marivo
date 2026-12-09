import { useTranslation } from "react-i18next";
import Icon, { type IconValue } from "./icon.component";
import { StatusBarItem, type StatusBarItemData } from "./status-bar-item.component";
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
  /** mode item shown on the right, just left of the save status (e.g. the current Blocking mode) */
  modeItem?: StatusBarItemData | null;
}

/**
 * Generic status bar (#290): on the right, an optional mode item (icon +
 * label, e.g. the current Blocking mode) stacked just left of the save
 * status — "Last saved at HH:MM:SS" always visible, preceded by a status
 * icon (All saved / Unsaved changes / Saving / Failed saving).
 * Presentational — the connected default export reads the StatusBarContext.
 */
export function StatusBarView(props: StatusBarViewProps) {
  const { t } = useTranslation("common");
  const { saveState, modeItem } = props;
  const statusKey = statusKeyOf(saveState);
  return (
    <div className={styles.bar} role="status">
      <span className={styles.right}>
        {modeItem ? <StatusBarItem {...modeItem} /> : null}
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
            <Icon value={STATUS_ICON[statusKey]} size="small" mode="primary" />
          </span>
          {saveState.lastSavedAt ? (
            <span className={styles.savedAt}>
              {t("statusBar.savedAt", { time: formatSaveTime(saveState.lastSavedAt) })}
            </span>
          ) : null}
        </span>
      </span>
    </div>
  );
}

/** Status bar connected to the StatusBarContext (#290). */
export function StatusBar() {
  const { saveState, modeItem } = useStatusBar();
  return <StatusBarView saveState={saveState} modeItem={modeItem} />;
}

export default StatusBar;
