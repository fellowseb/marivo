import { useEffect, useState } from "react";
import { Fragment } from "react/jsx-runtime";
import Skeleton from "../../components/skeleton.component";
import ScriptLine, { ScriptLineToBe } from "./script-line.component";
import styles from "./script.module.css";
import type { ScriptContext } from "./script.context";
import type { LineContent, LineEditableContent } from "./script.models";
import type { ScriptAnnotation } from "./script-annotations.lib";
import type { ScriptEditionContext } from "./script-edition.context";
import { findLineContentForDisplay, getLineContentForDisplayWithInfo } from "./script.utils";
import ScriptBreadcrumb from "./script-breadcrumb.component";

interface ScriptProps {
  scriptContext: ScriptContext | null;
  scriptEditionContext?: ScriptEditionContext | null;
  isEditable: boolean;
  /** Preview selection: line ids excluded from the import (rendered red). */
  excludedLineIds?: Set<string>;
  /** Memorization: line ids whose text is blurred ("hide my lines", issue 326). */
  hiddenTextLineIds?: Set<string>;
  /** Reports line-selection changes (used by the import-selection panel). */
  onSelectedLinesChange?: (ids: Set<string>) => void;
  onLineMenuClicked?: (id: string) => void;
  onLineDraftTextEdit?: (id: string, text: string) => void;
  onLineDraftInit?: (content: LineContent, text?: string, deleted?: boolean) => void;
  onLineEdit?: (id: string, content: LineEditableContent) => void;
  /** Blocking page: id of the line whose audio cue contains the playhead. */
  currentLineId?: string | null;
  /**
   * Memorization (#326): also apply the "current line" highlight when
   * currentLineId is set (Blocking gates it on onLineSeek so the Script page
   * breadcrumb doesn't highlight; the memorization player does want it)
   */
  highlightCurrentLine?: boolean;
  /** Blocking page (#269): reading progress 0..1 of the current line while playing. */
  readProgress?: number | null;
  /** Blocking page: click on a line seeks the playhead to it. */
  onLineSeek?: (id: string) => void;
  /** Inline annotations grouped by line id (#310). */
  annotationsByLine?: Map<string, ScriptAnnotation[]>;
  /** lines whose annotation bubbles are currently shown (#310) */
  annotationsActiveLines?: Set<string>;
  onToggleLineAnnotations?: (id: string) => void;
}

function Script(props: ScriptProps) {
  const { scriptContext, scriptEditionContext } = props;
  const [selectedLines, setSelectedLines] = useState(new Set<string>());
  // id of the line currently in edit mode, so the adjacent placeholders can
  // show their hover state (#314)
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const reportSelection = (ids: Set<string>) => {
    props.onSelectedLinesChange?.(ids);
  };
  const on = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setSelectedLines(new Set());
      reportSelection(new Set());
    }
    if (event.key === "Delete" && selectedLines.size) {
      // scriptContext.removeLines([...selectedLines]);
    }
  };
  useEffect(() => {
    document.addEventListener("keyup", on);
    return () => {
      document.removeEventListener("keyup", on);
    };
  }, [selectedLines]);
  const handleClick = () => {
    setSelectedLines((prev) => {
      const next = prev.size ? new Set<string>() : prev;
      reportSelection(next);
      return next;
    });
  };
  const handleSelectLine = (id: string, add: boolean) => {
    const had = selectedLines.has(id);
    setSelectedLines((prev) => {
      const selection = new Set<string>(add ? [...prev] : []);
      if (add) {
        if (had) {
          selection.delete(id);
        } else {
          selection.add(id);
        }
      } else {
        selection.add(id);
      }
      reportSelection(selection);
      return selection;
    });
  };
  let lineCount = 0;
  // breadcrumb select: blocking page seeks the playhead via onLineSeek; other
  // views scroll the heading's line into view. issue 325: the script scrolls
  // inside its own container on play pages (not the window), so use
  // scrollIntoView, which reaches whichever ancestor actually scrolls.
  const handleBreadcrumbSelect = (lineId: string) => {
    if (props.onLineSeek) {
      props.onLineSeek(lineId);
      return;
    }
    document
      .getElementById(`script-line-${lineId}`)
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  // outline entries carry the heading's lineId at runtime, even though the
  // context type omits it
  const outline = scriptContext?.outline as
    | { lineId: string; heading: string; headingLevel: number }[]
    | undefined;
  return (
    <div className={styles.scriptContent} onClick={handleClick}>
      {scriptContext ? (
        <>
          <div className={styles.breadcrumbSticky}>
            <ScriptBreadcrumb
              outline={outline ?? []}
              linesOrder={scriptContext.linesOrder}
              currentLineId={props.currentLineId ?? null}
              onSelect={handleBreadcrumbSelect}
            />
          </div>
          {scriptContext.linesOrder.map((lineId, i) => {
            const line = scriptContext.lines.get(lineId);
            if (!line) {
              return null;
            }
            // a line with no resolvable content (orphan after version
            // deletion etc.) can't be displayed — skip it, don't crash (#275)
            const displayContent = findLineContentForDisplay(
              line,
              scriptContext.lineContents,
              scriptContext.lineToContents,
            );
            if (!displayContent) {
              return null;
            }
            const [content, lineInfo] = getLineContentForDisplayWithInfo(
              line,
              scriptContext.lineContents,
              scriptContext.lineToContents,
            );
            const isDeletedSavedLine = content.deleted && content.type === "saved_version";
            if (line.type === "chartext" && !isDeletedSavedLine) {
              ++lineCount;
            }
            const selected = selectedLines.has(line.id);
            return isDeletedSavedLine ? null : (
              <Fragment key={line.id}>
                {props.isEditable ? (
                  <ScriptLineToBe
                    insertCueLine={scriptEditionContext?.insertCueLine}
                    insertFreetextLine={scriptEditionContext?.insertFreetextLine}
                    insertHeading={scriptEditionContext?.insertHeading}
                    characters={scriptContext.characters}
                    pos={i}
                    adjacentEditing={
                      editingLineId != null &&
                      (editingLineId === scriptContext.linesOrder[i - 1] ||
                        editingLineId === lineId)
                    }
                  />
                ) : (
                  // keep the placeholder's 3ch gap between lines on
                  // non-editable views (Blocking page, import preview)
                  <div className={styles.lineToBeSpacer} aria-hidden />
                )}
                <ScriptLine
                  onEditingChange={(editing) => setEditingLineId(editing ? line.id : null)}
                  selected={selected}
                  // the "current line" highlight (accent outline) is a
                  // blocking-playback concept: only apply it when onLineSeek
                  // is wired (Blocking page), not on the Script page where
                  // currentLineId only drives the breadcrumb overlay
                  current={
                    (props.onLineSeek != null || props.highlightCurrentLine === true) &&
                    props.currentLineId != null &&
                    line.id === props.currentLineId
                  }
                  readProgress={
                    props.currentLineId != null && line.id === props.currentLineId
                      ? (props.readProgress ?? null)
                      : null
                  }
                  onSeek={props.onLineSeek}
                  excluded={props.excludedLineIds?.has(line.id)}
                  hideText={props.hiddenTextLineIds?.has(line.id)}
                  onShowMenu={props.onLineMenuClicked}
                  onSelect={handleSelectLine}
                  onDraftTextEdit={props.onLineDraftTextEdit}
                  onDraftInit={props.onLineDraftInit}
                  onEdit={props.onLineEdit}
                  newlyInserted={props.scriptEditionContext?.insertedLineId === line.id}
                  annotations={props.annotationsByLine?.get(line.id)}
                  annotationsActive={props.annotationsActiveLines?.has(line.id)}
                  onToggleAnnotations={props.onToggleLineAnnotations}
                  num={lineCount}
                  line={line}
                  characters={scriptContext.characters}
                  key={line.id}
                  isEditable={props.isEditable}
                  content={content}
                  lineInfo={lineInfo}
                />
              </Fragment>
            );
          })}
          {props.isEditable ? (
            <ScriptLineToBe
              insertCueLine={scriptEditionContext?.insertCueLine}
              insertFreetextLine={scriptEditionContext?.insertFreetextLine}
              insertHeading={scriptEditionContext?.insertHeading}
              characters={scriptContext.characters}
              pos={scriptContext.linesOrder.length}
              adjacentEditing={
                editingLineId === scriptContext.linesOrder[scriptContext.linesOrder.length - 1]
              }
            />
          ) : (
            <div className={styles.lineToBeSpacer} aria-hidden />
          )}
        </>
      ) : (
        <div className={styles.skeletonContainer}>
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
          <Skeleton hideImage={true} />
        </div>
      )}
    </div>
  );
}

export default Script;
