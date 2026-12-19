import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import classNames from "classnames";
import { breadcrumbForLine, type BreadcrumbOutlineEntry } from "./script-breadcrumb.lib";
import styles from "./script-breadcrumb.module.css";

interface BlockingScriptBreadcrumbProps {
  outline: BreadcrumbOutlineEntry[];
  linesOrder: string[];
  currentLineId: string | null;
  /** select a heading: scroll the script view to it AND seek the playhead */
  onSelect: (lineId: string) => void;
}

/**
 * Breadcrumb overlay centered above the script view (#312): a pill showing
 * the ancestor-heading chain of the current line (title heading skipped).
 * Clicking the pill opens a custom dropdown with the full outline to jump
 * to any header. issue 325: 1rem UI font, not the script's heading font —
 * the outline hierarchy is shown by indentation.
 */
export function BlockingScriptBreadcrumb(props: BlockingScriptBreadcrumbProps) {
  const { t } = useTranslation("script");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const chain = useMemo(
    () => breadcrumbForLine(props.outline, props.linesOrder, props.currentLineId),
    [props.outline, props.linesOrder, props.currentLineId],
  );
  const currentHeadingId = chain.length > 0 ? chain[chain.length - 1].lineId : null;

  // close on outside mousedown / Escape
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={styles.overlay}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className={styles.barRow}>
        <div className={styles.pillWrap}>
          <button
            type="button"
            className={styles.bar}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-label={t("breadcrumb.label")}
            title={t("breadcrumb.label")}
            onClick={() => setOpen((o) => !o)}
          >
            <span className={styles.crumb}>
              {chain.length > 0
                ? chain.map((h, i) => (
                    <span key={h.lineId}>
                      {i > 0 ? <span className={styles.separator}> › </span> : null}
                      <span>{h.heading}</span>
                    </span>
                  ))
                : t("breadcrumb.empty")}
            </span>
            <span className={styles.chevron}>{open ? "▴" : "▾"}</span>
          </button>
        </div>
      </div>
      {open ? (
        <ul className={styles.dropdown} aria-label={t("navigate.outline")}>
          {props.outline
            .filter(({ headingLevel }) => headingLevel > 0) // skip the root title heading
            .map(({ heading, headingLevel, lineId }) => (
              <li key={lineId}>
                <button
                  type="button"
                  className={classNames(styles.item, {
                    [styles.itemActive]: lineId === currentHeadingId,
                  })}
                  style={{ paddingLeft: `${6 + headingLevel * 14}px` } as CSSProperties}
                  aria-pressed={lineId === currentHeadingId}
                  onClick={() => {
                    setOpen(false);
                    props.onSelect(lineId);
                  }}
                >
                  {heading}
                </button>
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}

export default BlockingScriptBreadcrumb;
