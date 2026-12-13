import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Select, { type SelectItem } from "../../components/select.component";
import {
  breadcrumbForLine,
  outlineItemPrefix,
  type BreadcrumbOutlineEntry,
} from "./blocking-script-breadcrumb.lib";
import styles from "./blocking-script-breadcrumb.module.css";

interface BlockingScriptBreadcrumbProps {
  outline: BreadcrumbOutlineEntry[];
  linesOrder: string[];
  currentLineId: string | null;
  /** select a heading: scroll the script view to it AND seek the playhead */
  onSelect: (lineId: string) => void;
}

/**
 * Breadcrumb overlay at the top of the script view (#312): shows the
 * ancestor-heading chain of the current line (title heading skipped),
 * e.g. "Act I › Scene 1". Clicking it opens a dropdown with the full
 * outline — same tree list as the Navigate panel — to jump to any header.
 */
export function BlockingScriptBreadcrumb(props: BlockingScriptBreadcrumbProps) {
  const { t } = useTranslation("blocking");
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

  const items: SelectItem[] = props.outline.map(({ heading, headingLevel, lineId }, idx, arr) => ({
    id: lineId,
    label: heading,
    prefix: outlineItemPrefix(headingLevel, idx === arr.length - 1),
    selected: lineId === currentHeadingId,
  }));

  return (
    <div ref={rootRef} className={styles.overlay}>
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
          {chain.length > 0 ? chain.map((h) => h.heading).join(" › ") : t("breadcrumb.empty")}
        </span>
        <span className={styles.chevron}>{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className={styles.dropdown}>
          <div className={styles.dropdownTitle}>{t("navigate.outline")}</div>
          <Select
            rows={8}
            items={items}
            ariaLabel={t("navigate.outline")}
            onSelect={(id) => {
              setOpen(false);
              props.onSelect(id);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export default BlockingScriptBreadcrumb;
