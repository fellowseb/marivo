import type { ReactNode } from "react";
import styles from "./select.module.css";

export interface SelectItem {
  id: string;
  label: ReactNode;
  selected?: boolean;
  prefix?: ReactNode;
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
  // roving tabindex: Tab enters the list on the selected item (or the first)
  const selectedIndex = items.findIndex((item) => item.selected);
  const tabStopIndex = selectedIndex === -1 ? 0 : selectedIndex;
  return (
    <ul
      className={className ? `${styles.list} ${className}` : styles.list}
      aria-label={ariaLabel}
      style={{ minHeight: heightPx, maxHeight: heightPx }}
    >
      {items.map((item, idx) => (
        <li key={item.id} className={styles.listItem}>
          <button
            type="button"
            className={item.selected ? styles.itemActive : styles.item}
            aria-pressed={item.selected ?? false}
            tabIndex={idx === tabStopIndex ? 0 : -1}
            onClick={onSelect ? () => onSelect(item.id) : undefined}
          >
            {item.prefix}
            <span className={styles.label}>{item.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default Select;
