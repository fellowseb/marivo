import type { ReactNode } from "react";
import Icon, { type IconValue } from "./icon.component";
import styles from "./status-bar-item.module.css";

/** Data for one icon+label item in the status bar (#293). */
export interface StatusBarItemData {
  icon: IconValue;
  label: ReactNode;
  /** optional trailing hint, rendered muted (e.g. "(ESC to exit)") */
  hint?: ReactNode;
}

export interface StatusBarItemProps extends StatusBarItemData {
  /** tooltip on the whole item */
  title?: string;
}

/**
 * Generic status bar item: a small icon followed by a label, with an optional
 * muted hint (#293). Used e.g. for the current Blocking mode on the right
 * side of the bar, next to the save status.
 */
export function StatusBarItem(props: StatusBarItemProps) {
  return (
    <span className={styles.item} title={props.title}>
      <Icon value={props.icon} size="small" mode="primary" />
      <span className={styles.label}>{props.label}</span>
      {props.hint ? <span className={styles.hint}>{props.hint}</span> : null}
    </span>
  );
}

export default StatusBarItem;
