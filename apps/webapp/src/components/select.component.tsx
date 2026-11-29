import type { ReactNode } from "react";
import styles from "./select.module.css";

export interface SelectItem {
  id: string;
  label: ReactNode;
  selected?: boolean;
  prefix?: ReactNode;
}

interface SelectProps {
  items: SelectItem[];
  onSelect?: (id: string) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Generic selectable list. Each item renders as a full-width button; the
 * selected item gets the accent style and aria-pressed. An optional prefix
 * (e.g. tree glyphs in an outline) is rendered before the label.
 */
function Select(props: SelectProps) {
  const { items, onSelect, className, ariaLabel } = props;
  return (
    <ul className={className ? `${styles.list} ${className}` : styles.list} aria-label={ariaLabel}>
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
          </button>
        </li>
      ))}
    </ul>
  );
}

export default Select;
