import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEventHandler,
  type KeyboardEventHandler,
  type MouseEventHandler,
  type PropsWithChildren,
  type ReactNode,
} from "react";
import classNames from "classnames";
import { useTranslation } from "react-i18next";
import { v4 as uuidV4 } from "uuid";
import Icon from "../../components/icon.component";
import {
  annotateRangesToHtml,
  rangesForLine,
  type ScriptAnnotation,
} from "./script-annotations.lib";
import {
  type CueLineEditableContent,
  type FreeTextLineEditableContent,
  type HeadingLineEditableContent,
  type Line,
  type LineContent,
  type LineEditableContent,
  type LineInfo,
} from "./script.models";
import {
  handleDirections,
  highlightCurrentWord,
  replaceBreaklines,
  printCharacterName,
} from "./script.utils";
import styles from "./script-line.module.css";

interface ScriptLineProps {
  line: Line;
  lineInfo: LineInfo;
  content: LineContent;
  num?: number;
  isEditable: boolean;
  newlyInserted?: boolean;
  onShowMenu?: (id: string) => void;
  onSelect?: (id: string, add: boolean) => void;
  onDraftTextEdit?: (contentId: string, text: string) => void;
  onDraftInit?: (content: LineContent, text?: string, deleted?: boolean) => void;
  onEdit?: (id: string, content: LineEditableContent) => void;
  selected?: boolean;
  /** Preview selection: when set, the line is dimmed (excluded from the import). */
  excluded?: boolean;
  /** Memorization: blur the line's text ("hide my lines", issue 326). */
  hideText?: boolean;
  /** Blocking page: line whose audio cue contains the playhead (highlighted). */
  current?: boolean;
  /**
   * Blocking page (#269): reading progress 0..1 of this line while playing;
   * the words already read are highlighted. Only set on the current line.
   */
  readProgress?: number | null;
  /** Blocking page: click on the line seeks the playhead to it. */
  onSeek?: (id: string) => void;
  /** Inline annotations of this line (#310): drives the right-edge icon + blue ranges. */
  annotations?: ScriptAnnotation[];
  /** true when this line's annotation bubbles are currently shown (#310) */
  annotationsActive?: boolean;
  onToggleAnnotations?: (id: string) => void;
  /** reports edit-mode enter/leave so adjacent placeholders can react (#314) */
  onEditingChange?: (editing: boolean) => void;
  characters: { [id: string]: string };
}

function ScriptLine(props: ScriptLineProps) {
  const { t } = useTranslation("script");
  const timeoutIdRef = useRef<number>(null);
  const { characters, content: lineContent, isEditable, line } = props;
  const newlyInserted = useRef(props.newlyInserted);
  const lineEditableContentRef = useRef<HTMLDivElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [offset, setOffset] = useState<number | undefined>();

  // restore the caret to `offset` after a keyup while editing, and reset
  // `offset` when editing stops. Deps are required: without them the effect
  // re-ran after every render and its setOffset could nest updates until
  // React aborted with "Maximum update depth exceeded" (#272)
  useLayoutEffect(() => {
    if (!isEditing) {
      setOffset(undefined);
      return;
    }
    const curr = lineEditableContentRef.current;
    if (offset !== undefined && curr) {
      setOffset(undefined);
      const newRange = document.createRange();
      if (curr.childNodes.length) {
        newRange.setStart(curr.childNodes[0], offset);
        const selection = document.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(newRange);
        }
      }
    }
  }, [isEditing, offset]);

  const handleLineFocus = () => {
    if (isEditable) {
      // capture the caret before entering edit mode: the edit-mode re-render
      // swaps innerHTML to plain text, which resets the selection to the start
      // of the line; the layout effect above restores it from `offset` (#314)
      const selection = document.getSelection();
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      const curr = lineEditableContentRef.current;
      if (range && curr && curr.contains(range.startContainer)) {
        setOffset(range.startOffset);
      }
      setIsEditing(true);
      props.onEditingChange?.(true);
    }
  };
  const handleKeyUp: FormEventHandler = () => {
    if (!isEditable) {
      return;
    }
    const { current } = lineEditableContentRef;
    if (!current) {
      return;
    }
    // const { key } = event;
    // if (key === 'Escape') {
    //   current.blur();
    //   return true;
    // }
    // if (key === 'Tab') {
    //   return;
    // }
    // if (key.length === 1 || key === 'Delete' || key === 'Backspace') {
    // getRangeAt(0) throws IndexSizeError when the selection has no ranges
    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if (range) {
      setOffset(range.startOffset);
    }
    if (timeoutIdRef.current) {
      clearTimeout(timeoutIdRef.current);
    }
    timeoutIdRef.current = window.setTimeout(() => {
      // if (lineContent.type === 'draft') {
      //   props.onDraftTextEdit(lineContent.id, current.textContent);
      // } else {
      //   props.onDraftInit(lineContent, current.textContent);
      // }
      let editableContent: LineEditableContent;
      if (lineContent.lineType === "freetext") {
        editableContent = {
          lineType: lineContent.lineType,
          text: current.textContent,
          deleted: false,
        } satisfies FreeTextLineEditableContent;
      } else if (lineContent.lineType === "chartext") {
        editableContent = {
          lineType: lineContent.lineType,
          text: current.textContent,
          deleted: false,
          characters: lineContent.characters,
        } satisfies CueLineEditableContent;
      } else {
        editableContent = {
          lineType: lineContent.lineType,
          text: current.textContent,
          deleted: false,
          headingLevel: lineContent.headingLevel,
        } satisfies HeadingLineEditableContent;
      }
      props.onEdit?.(lineContent.lineId, editableContent);
      timeoutIdRef.current = null;
    }, 3000);
    // }
  };

  const handleLineBlur = () => {
    const { current } = lineEditableContentRef;
    if (current) {
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
        // if (lineContent.type === 'draft') {
        //   props.onDraftTextEdit(lineContent.id, current.textContent);
        // } else {
        //   props.onDraftInit(lineContent, current.textContent);
        // }
        let editableContent: LineEditableContent;
        if (lineContent.lineType === "freetext") {
          editableContent = {
            lineType: lineContent.lineType,
            text: current.textContent,
            deleted: false,
          } satisfies FreeTextLineEditableContent;
        } else if (lineContent.lineType === "chartext") {
          editableContent = {
            lineType: lineContent.lineType,
            text: current.textContent,
            deleted: false,
            characters: lineContent.characters,
          } satisfies CueLineEditableContent;
        } else {
          editableContent = {
            lineType: lineContent.lineType,
            text: current.textContent,
            deleted: false,
            headingLevel: lineContent.headingLevel,
          } satisfies HeadingLineEditableContent;
        }
        props.onEdit?.(lineContent.lineId, editableContent);
        timeoutIdRef.current = null;
      }
    }
    setIsEditing(false);
    props.onEditingChange?.(false);
  };
  const { hasPreviousVersions, hasSharedDraft, hasDraft } = props.lineInfo;
  // const isEdited =
  //   lineEditableContentRef.current &&
  //   lineContent.text !==
  //     (lineEditableContentRef.current?.childNodes ?? [])[0]?.nodeValue;
  const [prefixDirection, textWithoutPrefix] =
    isEditing || props.line.type !== "chartext"
      ? ["", lineContent.text]
      : handleDirections(lineContent.text);
  // inline annotations (#310): ranged annotations highlight their words in
  // blue via display:contents spans (no box, layout/caret untouched). Ranges
  // are stored against the full line text; the rendered text may drop a
  // direction prefix, so shift them. Skipped while editing.
  const lineRanges = rangesForLine(props.annotations);
  const prefixShift = lineContent.text.length - textWithoutPrefix.length;
  const annRanges = isEditing
    ? []
    : lineRanges
        .map((r) => ({ ...r, start: r.start - prefixShift, end: r.end - prefixShift }))
        .filter((r) => r.end > 0 && r.start < textWithoutPrefix.length);
  // whole-line annotations (no word range) are signaled by a blue line
  // number instead of the far-right icon — when the line has a number, even
  // if the line also has words-range annotations (their words stay blue) (#310)
  const hasAnnotations = (props.annotations?.length ?? 0) > 0;
  const hasWholeLine = (props.annotations ?? []).some(
    (a) => a.startChar == null || a.endChar == null,
  );
  const showNumInstead = hasWholeLine && line.type === "chartext" && props.num !== undefined;
  // editable tab: annotated words stay blue via display:contents spans, but
  // only while the line is not being edited (plain text keeps caret offsets
  // stable while typing — annRanges is already emptied in that case, #310)
  const textWithBRs =
    isEditable && isEditing
      ? textWithoutPrefix
      : replaceBreaklines(
          !isEditable && props.readProgress != null && lineContent.lineType === "chartext"
            ? highlightCurrentWord(textWithoutPrefix, props.readProgress, styles.wordRead)
            : annRanges.length > 0
              ? annotateRangesToHtml(textWithoutPrefix, annRanges, styles.annotatedText)
              : textWithoutPrefix,
        );
  const dangerouslySetInnerHTML = useMemo(() => ({ __html: textWithBRs }), [textWithBRs]);
  const isHeading = lineContent.lineType === "heading";
  const focusOnNewMount = useEffectEvent(() => {
    if (newlyInserted.current) {
      lineEditableContentRef.current?.focus();
    }
  });
  useEffect(() => {
    focusOnNewMount();
  }, []);
  // useLayoutEffect(() => {
  //   if (isEditing) {
  //     const selection = window.getSelection();
  //     if (selection) {
  //       const textNode = (lineEditableContentRef.current?.childNodes ?? [])[0];
  //       if (textNode) {
  //         // if (newlyInserted.current) {
  //         //   const range = new Range();
  //         //   range.selectNode(textNode);
  //         //   selection.removeAllRanges();
  //         //   selection.addRange(range);
  //         //   newlyInserted.current = false;
  //         // } else {
  //         selection.setPosition(textNode, textNode.nodeValue?.length);
  //         // }
  //       }
  //     }
  //   }
  // }, [isEditing]);
  const handleClick = () => {
    lineEditableContentRef.current?.focus();
  };
  const handleHandleClick: MouseEventHandler = (event) => {
    // when a seek handler is provided (Blocking page), the handle seeks
    // instead of toggling the import selection
    if (props.onSeek) {
      props.onSeek(props.line.id);
      event.stopPropagation();
      return;
    }
    // line selection works in read-only mode too (import preview); never let
    // the click bubble to the script container, which would clear the selection
    props.onSelect?.(props.line.id, event.ctrlKey);
    event.stopPropagation();
    if (isEditable) {
      event.preventDefault();
    }
  };
  const handleMenuClick = () => {
    props.onShowMenu?.(props.line.id);
  };
  return (
    <>
      <div
        id={`script-line-${props.line.id}`}
        className={classNames({
          [styles.replique]: true,
          [styles.editableReplique]: isEditable,
          [styles.selected]: Boolean(props.selected),
          [styles.excluded]: Boolean(props.excluded),
          [styles.current]: Boolean(props.current),
        })}
        onClick={props.onSeek ? () => props.onSeek?.(props.line.id) : undefined}
      >
        <div
          className={classNames({
            [styles.repliqueHandle]: true,
          })}
          onClick={handleHandleClick}
        >
          {line.type === "chartext" && props.num !== undefined ? (
            <div
              className={classNames({
                [styles.repliqueNum]: true,
                [styles.repliqueNumAnnotated]: Boolean(showNumInstead),
              })}
              onClick={
                showNumInstead
                  ? (e) => {
                      e.stopPropagation();
                      props.onToggleAnnotations?.(props.line.id);
                    }
                  : undefined
              }
              title={showNumInstead ? t("annotations.toggle") : undefined}
            >
              {props.num}
            </div>
          ) : null}
        </div>
        {lineContent.lineType === "chartext" && lineContent.characters.length ? (
          <div
            className={classNames({
              [styles.repliqueCharacter]: true,
              [styles.repliqueDeleted]: lineContent.deleted,
            })}
            onClick={handleClick}
          >
            {lineContent.characters.map(printCharacterName(characters)).join(", ")}
            {prefixDirection ? ` ${prefixDirection}` : null}
          </div>
        ) : null}
        <div>
          <div
            className={classNames({
              [styles.repliqueText]: true,
              [styles.hiddenText]: Boolean(props.hideText),
              [styles.repliqueDeleted]: lineContent.deleted,
              [styles.freetextLine]: line.type === "freetext",
              [styles.partName]: isHeading,
              [styles.partNameDepth0]: isHeading && lineContent.headingLevel === 0,
              [styles.partNameDepth1]: isHeading && lineContent.headingLevel === 1,
              [styles.partNameDepth2]: isHeading && lineContent.headingLevel === 2,
              [styles.partNameDepth3]: isHeading && lineContent.headingLevel === 3,
              [styles.partNameDepth4]: isHeading && lineContent.headingLevel === 4,
              [styles.partNameDepth5]: isHeading && lineContent.headingLevel === 5,
            })}
            spellCheck={true}
            contentEditable={isEditable ? "plaintext-only" : false}
            onFocus={handleLineFocus}
            onBlur={handleLineBlur}
            onInput={handleKeyUp}
            ref={lineEditableContentRef}
            dangerouslySetInnerHTML={dangerouslySetInnerHTML}
            suppressContentEditableWarning={true}
          ></div>
          {hasAnnotations && !showNumInstead ? (
            <button
              type="button"
              className={classNames({
                [styles.annotationsIndicator]: true,
                [styles.annotationsIndicatorActive]: Boolean(props.annotationsActive),
              })}
              onClick={(e) => {
                e.stopPropagation();
                props.onToggleAnnotations?.(props.line.id);
              }}
              title={t("annotations.toggle")}
              aria-label={t("annotations.toggle")}
              aria-pressed={Boolean(props.annotationsActive)}
            >
              <Icon value="characterLine" size="small" mode="secondary" />
            </button>
          ) : null}
          {props.onShowMenu ? (
            <div
              className={classNames({
                [styles.menuHandle]: true,
              })}
              onClick={handleMenuClick}
              style={{
                anchorName: "--menu-anchor-" + line.id,
              }}
            >
              <div
                className={classNames({
                  [styles.sharedDraftsIndicator]: true,
                  [styles.indicatorDisabled]: !hasSharedDraft,
                })}
              />
              <div
                className={classNames({
                  [styles.unsavedDraftIndicator]: true,
                  [styles.indicatorDisabled]: !hasDraft,
                })}
              />
              <div
                className={classNames({
                  [styles.previousVersionsIndicator]: true,
                  [styles.indicatorDisabled]: !hasPreviousVersions,
                })}
              />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

interface ScriptLineToBeProps {
  characters: { [id: string]: string };
  pos: number;
  insertHeading?: (pos: number, level: number) => void;
  insertFreetextLine?: (pos: number, c: string) => void;
  insertCueLine?: (pos: number, charId: string) => void;
  /** a neighbouring line is being edited: show the hover state (#314) */
  adjacentEditing?: boolean;
}

function sortByCharacterName(lhs: [string, string], rhs: [string, string]) {
  return lhs[1].localeCompare(rhs[1]);
}

export function ScriptLineToBe(props: PropsWithChildren<ScriptLineToBeProps>) {
  const { t } = useTranslation("script");
  const elemRef = useRef<HTMLDivElement>(null);
  const sortedChars = Object.entries(props.characters).sort(sortByCharacterName);
  const newCharacterName = t("placeholder.newCharacter", { n: sortedChars.length + 1 });
  const insertNewCharacter = () => {
    props.insertCueLine?.(props.pos, uuidV4(), newCharacterName);
  };
  const handleKeyUp: KeyboardEventHandler = ({ key }) => {
    if (key.length == 1 && /[0-9]/.test(key)) {
      const digit = parseInt(key, 10);
      if (Number.isInteger(digit) && showHeadingMenu) {
        props.insertHeading?.(props.pos, digit);
      } else if (Number.isInteger(digit) && showCharactersMenu) {
        if (digit === 0) {
          insertNewCharacter();
        } else {
          const entry = sortedChars[digit - 1];
          if (entry) {
            props.insertCueLine?.(props.pos, entry[0]);
          }
        }
      }
    } else if (key === "#") {
      setShowHeadingMenu((prev) => !prev);
      setShowCharactersMenu(false);
      return true;
    } else if (key === "@") {
      setShowCharactersMenu((prev) => !prev);
      setShowHeadingMenu(false);
      return true;
    } else if (key.length == 1 || (key.length > 1 && /[^a-zA-Z0-9]/.test(key))) {
      props.insertFreetextLine?.(props.pos, key);
    } else if (key === "Escape") {
      if (showHeadingMenu) {
        setShowHeadingMenu(false);
      } else if (showCharactersMenu) {
        setShowCharactersMenu(false);
      } else {
        elemRef.current?.blur();
      }
      return true;
    }
  };
  const handleBlur = () => {
    setShowHeadingMenu(false);
    setShowCharactersMenu(false);
  };
  const [showHeadingMenu, setShowHeadingMenu] = useState(false);
  const [showCharactersMenu, setShowCharactersMenu] = useState(false);
  // clickable action inside the instructions; mousedown is prevented so the
  // placeholder keeps focus (its blur handler would close the menus)
  const actionButton = (label: string, onClick: () => void) => (
    <button
      type="button"
      className={styles.inlineAction}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {label}
    </button>
  );
  // clickable row inside a menu; mousedown is prevented so the placeholder
  // keeps focus (its blur handler would close the menus)
  const menuItem = (key: string, kbd: string, label: ReactNode, onClick: () => void) => (
    <button
      key={key}
      type="button"
      className={styles.menuItem}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <kbd className="kbc-button no-container">{kbd}</kbd>
      {label}
    </button>
  );
  return (
    <div
      className={classNames({
        [styles.lineToBeContainer]: true,
        [styles.adjacentEditing]: Boolean(props.adjacentEditing),
      })}
      tabIndex={0}
      onKeyUp={handleKeyUp}
      onBlur={handleBlur}
      ref={elemRef}
    >
      <span className={styles.plus} aria-hidden>
        <Icon value="new" size="large" mode="secondary" customClassNames={[styles.plusIcon]} />
      </span>
      <span className={styles.instructions}>
        {t("placeholder.prefix")}{" "}
        {actionButton(t("placeholder.heading"), () => {
          setShowCharactersMenu(false);
          setShowHeadingMenu(true);
        })}{" "}
        (<kbd className="kbc-button no-container">#</kbd>),{" "}
        {actionButton(t("placeholder.cueLine"), () => {
          setShowHeadingMenu(false);
          setShowCharactersMenu(true);
        })}{" "}
        (<kbd className="kbc-button no-container">@</kbd>) {t("placeholder.or")}{" "}
        {actionButton(t("placeholder.freeText"), () => props.insertFreetextLine?.(props.pos, ""))}
      </span>
      <div
        className={classNames({
          [styles.headingsMenu]: true,
          [styles.hidden]: !showHeadingMenu,
        })}
      >
        {menuItem(
          "heading-0",
          "0",
          <span className={classNames([styles.partName, styles.partNameDepth0])}>Title</span>,
          () => props.insertHeading?.(props.pos, 0),
        )}
        {menuItem(
          "heading-1",
          "1",
          <span className={classNames([styles.partName, styles.partNameDepth1])}>
            Acte / Heading level 1
          </span>,
          () => props.insertHeading?.(props.pos, 1),
        )}
        {menuItem(
          "heading-2",
          "2",
          <span className={classNames([styles.partName, styles.partNameDepth2])}>
            Scène / Heading level 2
          </span>,
          () => props.insertHeading?.(props.pos, 2),
        )}
        {menuItem(
          "heading-3",
          "3",
          <span className={classNames([styles.partName, styles.partNameDepth3])}>
            Heading level 3
          </span>,
          () => props.insertHeading?.(props.pos, 3),
        )}
        {menuItem(
          "heading-4",
          "4",
          <span className={classNames([styles.partName, styles.partNameDepth4])}>
            Heading level 4
          </span>,
          () => props.insertHeading?.(props.pos, 4),
        )}
      </div>
      <div
        className={classNames({
          [styles.headingsMenu]: true,
          [styles.hidden]: !showCharactersMenu,
        })}
      >
        {menuItem("new-character", "0", <span>{newCharacterName}</span>, insertNewCharacter)}
        {sortedChars.map(([id, name], idx) =>
          menuItem(id, `${idx + 1}`, <span>{name}</span>, () =>
            props.insertCueLine?.(props.pos, id),
          ),
        )}
      </div>
    </div>
  );
}

export default ScriptLine;
