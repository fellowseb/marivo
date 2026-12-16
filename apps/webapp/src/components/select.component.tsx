import type { ReactNode } from "react";
import styles from "./select.module.css";

export interface SelectItem {
  id: string;
  label: ReactNode;
  selected?: boolean;
  prefix?: ReactNode;
  /** rendered at the far right of the row (e.g. a status icon) */
  suffix?: ReactNode;
}

/** Fixed row height so the visible-rows math below is exact. */
export const SELECT_ROW_HEIGHT_PX = 26;
const SELECT_LIST_PADDING_PX = 8; // 4px top + 4px bottom

interface SelectProps {
  items: SelectItem[];
  onSelect?: (id: string) => void;
  className?: string;
  ariaLabel?: string;
  /** Number of visible rows before the list scrolls (default 5). */
  rows?: number;
  /**
   * Multiple selection: several items can be active at once (the parent owns
   * the selected state and toggles in onSelect). Single mode (default) is
   * typically paired with the parent replacing the selection.
   */
  multiple?: boolean;
}

/**
 * Generic selectable list. Each item renders as a full-width button; the
 * selected item gets the accent style and aria-pressed. An optional prefix
 * (e.g. tree glyphs in an outline) is rendered before the label. The list
 * always reserves space for `rows` items and scrolls beyond that.
 */
function Select(props: SelectProps) {
  const { items, onSelect, className, ariaLabel } = props;
  const rows = props.rows ?? 5;
  const heightPx = rows * SELECT_ROW_HEIGHT_PX + SELECT_LIST_PADDING_PX;
  return (
    <ul
      className={className ? `${styles.list} ${className}` : styles.list}
      role="listbox"
      aria-label={ariaLabel}
      aria-multiselectable={props.multiple === true ? true : undefined}
      style={{ minHeight: heightPx, maxHeight: heightPx }}
    >
      {items.map((item) => (
        <li key={item.id} className={styles.listItem}>
          <button
            type="button"
            className={item.selected ? styles.itemActive : styles.item}
            aria-pressed={item.selected ?? false}
            onClick={onSelect ? () => onSelect(item.id) : undefined}
          >
            {item.prefix}
            <span className={styles.label}>{item.label}</span>
            {item.suffix ? <span className={styles.suffix}>{item.suffix}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

export default Select;
