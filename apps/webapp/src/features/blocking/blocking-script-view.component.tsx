import { forwardRef, useImperativeHandle, useRef } from "react";
import { useTranslation } from "react-i18next";
import styles from "./blocking-script-view.module.css";

export interface ScriptViewLine {
  id: string;
  type: string;
  text: string;
  speaker: string | null;
  headingLevel: number | null;
}

export interface BlockingScriptViewHandle {
  /** scroll so the line sits at the read line (does NOT trigger scroll-seek) */
  scrollToLine: (lineId: string) => void;
}

interface BlockingScriptViewProps {
  lines: ScriptViewLine[];
  /** line whose audio cue contains the playhead */
  currentLineId: string | null;
  /** click on a line: seek the playhead to that line's timestamp */
  onSeekLine: (lineId: string) => void;
  /** scroll: the line under the read line becomes the current timestamp */
  onScrollSeek: (lineId: string) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

/** position of the read-line marker, as a fraction of the viewport height */
const READ_LINE_FRACTION = 1 / 3;

/**
 * Left script view of the Blocking page (#251): the whole script, read-only,
 * one-page-width column on the left of the stage editor. A fixed read-line
 * marker sits at 1/3 of the height; scrolling moves the timestamp to the
 * line under it. Clicking a line seeks too. Programmatic scrolls (from the
 * playhead or the Navigate panel) are flagged so they don't re-trigger the
 * scroll→seek handler.
 */
export const BlockingScriptView = forwardRef<BlockingScriptViewHandle, BlockingScriptViewProps>(
  function BlockingScriptView(props, ref) {
    const { t } = useTranslation("blocking");
    const suppressScrollSeekRef = useRef(false);

    useImperativeHandle(ref, () => ({
      scrollToLine: (lineId: string) => {
        const scroller = props.scrollRef.current;
        const el = scroller?.querySelector(`[data-line-id="${lineId}"]`);
        if (!scroller || !el) return;
        suppressScrollSeekRef.current = true;
        // put the line on the read-line marker
        scroller.scrollTop =
          (el as HTMLElement).offsetTop - scroller.clientHeight * READ_LINE_FRACTION;
        // the flag is consumed by the resulting scroll event; clear it next
        // frame in case no scroll event fires (already at the position)
        requestAnimationFrame(() => {
          suppressScrollSeekRef.current = false;
        });
      },
    }));

    const handleScroll = () => {
      const scroller = props.scrollRef.current;
      if (!scroller) return;
      if (suppressScrollSeekRef.current) return;
      const readY = scroller.scrollTop + scroller.clientHeight * READ_LINE_FRACTION;
      // the line closest to the read line
      let best: string | null = null;
      let bestDist = Infinity;
      for (const el of Array.from(scroller.querySelectorAll<HTMLElement>("[data-line-id]"))) {
        const dist = Math.abs(el.offsetTop - readY);
        if (dist < bestDist) {
          bestDist = dist;
          best = el.dataset.lineId ?? null;
        }
      }
      if (best) props.onScrollSeek(best);
    };

    return (
      <div className={styles.scriptViewWrap}>
        <div
          ref={props.scrollRef}
          className={styles.scriptView}
          aria-label={t("scriptView.label")}
          onScroll={handleScroll}
        >
          {props.lines.map((line) => (
            <div
              key={line.id}
              data-line-id={line.id}
              className={[
                styles.line,
                line.headingLevel !== null ? styles.heading : "",
                line.headingLevel !== null ? (styles[`heading${line.headingLevel}`] ?? "") : "",
                line.id === props.currentLineId ? styles.current : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => props.onSeekLine(line.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") props.onSeekLine(line.id);
              }}
            >
              {line.speaker ? <div className={styles.speaker}>{line.speaker}</div> : null}
              <div className={styles.text}>{line.text}</div>
            </div>
          ))}
        </div>
        {/* read-line marker overlay at 1/3 of the height */}
        <div
          className={styles.readLine}
          style={{ top: `${READ_LINE_FRACTION * 100}%` }}
          aria-hidden
        />
      </div>
    );
  },
);

export default BlockingScriptView;
