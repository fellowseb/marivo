import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./icon.component";
import styles from "./combobox.module.css";

export interface ComboboxOption<T> {
  id: T;
  label: string;
  /** rendered at the left of the option row and of the closed value (#211) */
  prefix?: ReactNode;
  /** rendered at the far right of the option row (e.g. a mini visual) */
  suffix?: ReactNode;
}

interface ComboboxProps<T> {
  options: ComboboxOption<T>[];
  value: T | null;
  onChange: (id: T) => void;
  ariaLabel?: string;
  placeholder?: string;
}

/**
 * Generic combobox: a button showing the selected option, opening a
 * dropdown list on click. Closes on selection, Escape or outside click.
 */
function Combobox<T extends string>(props: ComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = props.options.find((o) => o.id === props.value);

  // close on outside click
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.combobox} ref={rootRef}>
      <button
        type="button"
        className={styles.button}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={props.ariaLabel}
        title={selected?.label ?? props.placeholder}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={styles.valueWrap}>
          {selected?.prefix ? <span className={styles.valuePrefix}>{selected.prefix}</span> : null}
          <span className={styles.value}>{selected?.label ?? props.placeholder ?? ""}</span>
        </span>
        <Icon value="triangleDown" size="small" mode="primary" />
      </button>
      {open ? (
        <ul className={styles.dropdown} role="listbox" aria-label={props.ariaLabel}>
          {props.options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                role="option"
                aria-selected={o.id === props.value}
                className={o.id === props.value ? styles.optionActive : styles.option}
                onClick={() => {
                  props.onChange(o.id);
                  setOpen(false);
                }}
              >
                {o.prefix ? <span className={styles.optionPrefix}>{o.prefix}</span> : null}
                <span className={styles.optionLabel}>{o.label}</span>
                {o.suffix ? <span className={styles.optionSuffix}>{o.suffix}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export default Combobox;
