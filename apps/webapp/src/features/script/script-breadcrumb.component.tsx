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

/** per-level heading font size class, mirroring the script's partNameDepth* */
const DEPTH_CLASSES = [
  styles.depth0,
  styles.depth1,
  styles.depth2,
  styles.depth3,
  styles.depth4,
  styles.depth5,
];

function depthClass(headingLevel: number): string {
  return DEPTH_CLASSES[Math.min(Math.max(headingLevel, 0), DEPTH_CLASSES.length - 1)];
}

/**
 * Breadcrumb overlay centered above the script view (#312): a pill showing
 * the ancestor-heading chain of the current line (title heading skipped),
 * each segment in the font/size of its heading level as in the script itself.
 * Clicking the pill opens a custom dropdown with the full outline — every
 * entry in its own level's heading font — to jump to any header.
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
    <div className={styles.overlay}>
      <div
        ref={rootRef}
        className={styles.pillWrap}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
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
                    <span className={classNames(styles.headingFont, depthClass(h.headingLevel))}>
                      {h.heading}
                    </span>
                  </span>
                ))
              : t("breadcrumb.empty")}
          </span>
          <span className={styles.chevron}>{open ? "▴" : "▾"}</span>
        </button>
        {open ? (
          <ul className={styles.dropdown} aria-label={t("navigate.outline")}>
            {props.outline
              .filter(({ headingLevel }) => headingLevel > 0) // skip the root title heading
              .map(({ heading, headingLevel, lineId }) => (
                <li key={lineId}>
                  <button
                    type="button"
                    className={classNames(
                      styles.item,
                      styles.headingFont,
                      depthClass(headingLevel),
                      { [styles.itemActive]: lineId === currentHeadingId },
                    )}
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
    </div>
  );
}

export default BlockingScriptBreadcrumb;
