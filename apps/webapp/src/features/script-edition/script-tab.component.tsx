import { useTranslation } from "react-i18next";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "../../components/button.component";
import Icon from "../../components/icon.component";
import MenuDropdown from "../../components/menu-dropdown.component";
import Script from "../script/script.component";
import { useScriptContext } from "../script/script.context";
import { useRegisterStatusBarSaveState } from "../../components/status-bar.context";
import { useScriptEditionContext } from "../script/script-edition.context";
import type {
  CueLineEditableContent,
  HeadingLineEditableContent,
  LineContent,
  LineEditableContent,
} from "../script/script.models";
import { ScriptChangeHeadingDialog } from "./script-change-heading-dialog.component";
import { ScriptChangeCharactersDialog } from "./script-change-characters-dialog.component";
import { ScriptLineVersionsDialog } from "./script-line-versions-dialog.component";
import ScriptSearchPanel from "./script-search-panel.component";
import { useScriptPanels, useScriptTabToolbarContext } from "./script-tab-toolbar.context";
import { SidePanels } from "../../components/side-panels.component";
import styles from "./script-tab.module.css";
import ScriptCharactersPanel from "./script-characters-panel.component.tsx";
import {
  findLineContentForDisplay,
  getLineContentForDisplayWithInfo,
  getLinePreviousVersions,
  getLineSharedDrafts,
  handleDirections,
} from "../script/script.utils";
import {
  annotationsByLine,
  layoutBubbles,
  selectionToRange,
  sortAnnotationsByLineOrder,
  type ScriptAnnotation,
} from "../script/script-annotations.lib";
import { usePlayContext } from "../play-admin/play.context";
import { useTRPC } from "../../trpc";
import { safeSetItem } from "../../lib/safe-storage";
import { useMediaQuery } from "../../lib/use-media-query";
import { Dialog } from "../../components/dialog.component";
import ScriptAnnotationDialog from "./script-annotation-dialog.component";
import ScriptAnnotationsPanel from "./script-annotations-panel.component";

function ScriptTab() {
  const { t } = useTranslation("script");
  const scriptContext = useScriptContext();
  // issue 325: on narrow screens there is no side space for annotation
  // bubbles — annotations are listed in the annotations panel instead
  const isNarrow = useMediaQuery("(max-width: 900px)");
  // report this page's save state to the status bar (#290)
  useRegisterStatusBarSaveState("script", {
    saving: scriptContext.saving,
    saveError: null,
    lastSavedAt: scriptContext.lastSavedAt,
    unsaved: scriptContext.unsaved,
  });
  const scriptEditionContext = useScriptEditionContext();
  const handleInitDraft = (content: LineContent, text?: string, deleted?: boolean) => {
    scriptEditionContext?.initDraft(content, text, deleted);
  };
  const handleEditLineText = (id: string, text: string) => {
    scriptEditionContext?.editLineText(id, text);
  };
  const handleEdit = (id: string, content: LineEditableContent) => {
    scriptEditionContext?.editLine(id, content);
  };
  const [lineIdForMenu, setLineIdForMenu] = useState<string | null>(null);
  const [showChangeHeadingDialog, setShowChangeHeadingDialog] = useState(false);
  const [showChangeCharactersDialog, setShowChangeCharactersDialog] = useState(false);
  const [showPreviousVersionsDialog, setShowPreviousVersionsDialog] = useState(false);
  const [showSharedDraftsDialog, setShowSharedDraftsDialog] = useState(false);
  const { setShowSearchPanel, setShowCharactersPanel, setShowAnnotationsPanel } =
    useScriptTabToolbarContext();
  const scriptPanels = useScriptPanels();

  // --- inline annotations (#310) ---
  // keep in sync with .annotationBubble in script-tab.module.css
  const BUBBLE_W_PX = 240;
  const BUBBLE_EDGE_PX = 12;
  // the connector arrives near the top of the bubble, not at its vertical center
  const BUBBLE_CONNECTOR_TOP_PX = 16;
  // the connector reaches slightly past the bubble's border so it visibly
  // touches it (the bubble paints above the svg overlay)
  const BUBBLE_CONNECTOR_OVERLAP_PX = 6;
  const playContext = usePlayContext();
  const playUri = playContext?.dataOr(undefined)?.details.uri ?? "";
  const playPermissions = playContext?.dataOr(undefined)?.permissions;
  const canReadAnnotations = playPermissions?.annotationsRead === true;
  const canWriteAnnotations = playPermissions?.annotationsWrite === true;
  const canDeleteAnnotations = playPermissions?.annotationsDelete === true;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const annotationsQuery = useQuery(
    trpc.annotations.list.queryOptions(
      { uri: playUri },
      { enabled: canReadAnnotations && playUri !== "" },
    ),
  );
  const annotations = useMemo(
    () => annotationsQuery.data?.annotations ?? [],
    [annotationsQuery.data],
  );
  const createAnnotation = useMutation(
    trpc.annotations.create.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: trpc.annotations.list.queryKey({ uri: playUri }),
        });
      },
    }),
  );
  const deleteAnnotation = useMutation(
    trpc.annotations.delete.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: trpc.annotations.list.queryKey({ uri: playUri }),
        });
      },
    }),
  );
  const sortedAnnotations = useMemo(
    () => sortAnnotationsByLineOrder(annotations, scriptContext?.linesOrder ?? []),
    [annotations, scriptContext?.linesOrder],
  );
  const byLine = useMemo(() => annotationsByLine(annotations), [annotations]);
  const [annotating, setAnnotating] = useState<{
    lineId: string;
    startChar?: number;
    endChar?: number;
  } | null>(null);
  // annotation pending delete confirmation (#310)
  const [deletingAnnotation, setDeletingAnnotation] = useState<ScriptAnnotation | null>(null);
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  // issue 325: ids of the script lines currently visible on screen (narrow
  // screens only) — "Show annotations" lists the annotations of those lines
  const [visibleLineIds, setVisibleLineIds] = useState<ReadonlySet<string>>(new Set());
  // persisted "Show annotations" toggle (#310)
  const [showAllAnnotations, setShowAllAnnotations] = useState(
    () => localStorage.getItem("marivo:script-annotations-show-all") === "1",
  );
  const [selectionAnnotate, setSelectionAnnotate] = useState<{
    lineId: string;
    startChar: number;
    endChar: number;
    x: number;
    y: number;
  } | null>(null);
  // the tab container is the positioning context for annotation bubbles:
  // absolute inside it, they scroll with the script instead of floating fixed
  const containerRef = useRef<HTMLDivElement>(null);

  const handleToggleShowAll = (v: boolean) => {
    setShowAllAnnotations(v);
    safeSetItem("marivo:script-annotations-show-all", v ? "1" : "0");
    // issue 325: on phones the annotations live in the sheet accordion —
    // expand that panel (the toolbar that opens panels is hidden)
    if (v && isNarrow) scriptPanels.setActivePanel("annotations");
  };
  const handleToggleLineAnnotations = (lineId: string) => {
    setOpenLineId((prev) => (prev === lineId ? null : lineId));
    if (isNarrow) scriptPanels.setActivePanel("annotations");
  };
  // "current line" of the script, kept in memory only (no special display):
  // the line closest to the viewport center, refreshed on scroll (#310)
  const currentLineIdRef = useRef<string | null>(null);
  const [currentLineId, setCurrentLineId] = useState<string | null>(null);
  const lineIndexOf = (lineId: string | null | undefined) => {
    if (!lineId) return -1;
    return (scriptContext?.linesOrder ?? []).indexOf(lineId);
  };
  const activateAnnotation = (a: ScriptAnnotation) => {
    setOpenLineId(a.lineId);
    document.getElementById(`script-line-${a.lineId}`)?.scrollIntoView({ block: "center" });
  };
  // Next/Previous navigate relative to the current line (wrapping around)
  const jumpToNextAnnotation = () => {
    if (sortedAnnotations.length === 0) return;
    const cur = lineIndexOf(currentLineIdRef.current);
    const next = sortedAnnotations.find((a) => lineIndexOf(a.lineId) > cur) ?? sortedAnnotations[0];
    activateAnnotation(next);
  };
  const jumpToPreviousAnnotation = () => {
    if (sortedAnnotations.length === 0) return;
    const cur = lineIndexOf(currentLineIdRef.current);
    const prev =
      [...sortedAnnotations].reverse().find((a) => lineIndexOf(a.lineId) < cur) ??
      sortedAnnotations[sortedAnnotations.length - 1];
    activateAnnotation(prev);
  };
  const handleAnnotateLine = () => {
    if (lineIdForMenu) setAnnotating({ lineId: lineIdForMenu });
    setLineIdForMenu(null);
  };
  // selecting words in a line shows a floating Annotate button (#310)
  const handleMouseUp = () => {
    if (!canWriteAnnotations || !scriptContext) {
      setSelectionAnnotate(null);
      return;
    }
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionAnnotate(null);
      return;
    }
    const anchorEl = (sel.anchorNode as Node).parentElement;
    const lineEl = anchorEl?.closest("[id^='script-line-']") as HTMLElement | null;
    if (!lineEl) {
      setSelectionAnnotate(null);
      return;
    }
    const lineId = lineEl.id.replace("script-line-", "");
    const textEl = lineEl.querySelector("[class*='repliqueText']") as HTMLElement | null;
    if (!textEl) {
      setSelectionAnnotate(null);
      return;
    }
    const range = selectionToRange(textEl, sel);
    if (!range) {
      setSelectionAnnotate(null);
      return;
    }
    // DOM offsets are relative to the rendered text (direction prefix removed);
    // stored ranges are relative to the full saved text
    const content = findLineContentForDisplay(
      scriptContext.lines.get(lineId),
      scriptContext.lineContents,
      scriptContext.lineToContents,
    );
    const fullText = content?.text ?? "";
    const shift = fullText.length - handleDirections(fullText)[1].length;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    setSelectionAnnotate({
      lineId,
      startChar: range.start + shift,
      endChar: range.end + shift,
      x: rect.left,
      y: rect.bottom + 4,
    });
  };
  const activeLineIds = useMemo(() => {
    if (!canReadAnnotations) return new Set<string>();
    if (showAllAnnotations) {
      // issue 325: on narrow screens "show all" means the annotations of the
      // lines currently visible on screen (listed in the annotations panel)
      if (isNarrow) {
        return new Set(
          annotations.filter((a) => visibleLineIds.has(a.lineId)).map((a) => a.lineId),
        );
      }
      return new Set(annotations.map((a) => a.lineId));
    }
    return openLineId ? new Set([openLineId]) : new Set<string>();
  }, [canReadAnnotations, showAllAnnotations, annotations, openLineId, isNarrow, visibleLineIds]);
  // issue 325: on narrow screens the annotations of the active lines are
  // listed in the annotations panel (there is no side space for bubbles)
  const activeAnnotationItems = useMemo(() => {
    if (!isNarrow) return undefined;
    const linesOrder = scriptContext?.linesOrder ?? [];
    return sortedAnnotations
      .filter((a) => activeLineIds.has(a.lineId))
      .map((a) => ({
        id: a.id,
        text: a.text,
        authorName: a.authorName,
        lineId: a.lineId,
        lineNumber: linesOrder.indexOf(a.lineId) + 1,
      }));
  }, [isNarrow, sortedAnnotations, activeLineIds, scriptContext?.linesOrder]);
  // issue 325: on phones, expand the annotations panel of the sheet accordion
  // when annotations become active (e.g. "Show annotations" persisted from
  // desktop, or scrolling annotated lines into view)
  const hadActiveAnnotations = useRef(false);
  useEffect(() => {
    if (!isNarrow || !canReadAnnotations) return;
    const has = activeLineIds.size > 0;
    if (has && !hadActiveAnnotations.current) scriptPanels.setActivePanel("annotations");
    hadActiveAnnotations.current = has;
  }, [isNarrow, canReadAnnotations, activeLineIds, scriptPanels]);
  // bubble geometry: line positions are container-relative (scroll-invariant),
  // bubble heights are measured after render so the layout pass can stack
  // bubbles next to their line without overlapping each other (#310)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // track the "current line" (closest to the viewport center) on scroll (#310)
  useEffect(() => {
    const update = () => {
      const container = containerRef.current;
      if (!container) return;
      const lineEls = Array.from(container.querySelectorAll<HTMLElement>("[id^='script-line-']"));
      if (lineEls.length === 0) return;
      const mid = window.innerHeight / 2;
      let best: HTMLElement | null = null;
      let bestDist = Infinity;
      for (const el of lineEls) {
        const r = el.getBoundingClientRect();
        const dist = Math.abs(r.top + r.height / 2 - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = el;
        }
      }
      const id = best?.id.replace("script-line-", "") ?? null;
      if (id !== currentLineIdRef.current) {
        currentLineIdRef.current = id;
        setCurrentLineId(id);
      }
      // issue 325: track the lines visible on screen (narrow screens only)
      if (isNarrow) {
        const vh = window.innerHeight;
        const next = new Set<string>();
        for (const el of lineEls) {
          const r = el.getBoundingClientRect();
          if (r.bottom > 0 && r.top < vh) next.add(el.id.replace("script-line-", ""));
        }
        setVisibleLineIds((prev) =>
          prev.size === next.size && [...next].every((lineId) => prev.has(lineId)) ? prev : next,
        );
      }
    };
    update();
    // capture phase: scroll events don't bubble, but a capturing window
    // listener still hears them from any inner scroll container
    window.addEventListener("scroll", update, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", update, { capture: true });
    };
  }, [scriptContext?.linesOrder, mounted, isNarrow]);
  const bubbleRefs = useRef(new Map<string, HTMLDivElement>());
  const [bubbleHeights, setBubbleHeights] = useState<Record<string, number>>({});
  const bubbleItems = useMemo(
    () =>
      sortedAnnotations
        .filter((a) => activeLineIds.has(a.lineId))
        .map((a) => {
          const el = document.getElementById(`script-line-${a.lineId}`);
          const rect = el?.getBoundingClientRect();
          const containerRect = containerRef.current?.getBoundingClientRect();
          // connector source: the annotated text span for ranged annotations
          // (measured via a DOM Range because the span is display:contents and
          // has no box), the characters line for whole-line annotations, else
          // the line itself
          const ranged = a.startChar != null && a.endChar != null;
          let srcRect: DOMRect | null = null;
          if (ranged && el) {
            const span = el.querySelector(`[data-annotation-id="${a.id}"]`);
            if (span) {
              const range = document.createRange();
              range.selectNodeContents(span);
              const rects = range.getClientRects();
              srcRect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
            }
          }
          if (!srcRect) {
            const fallbackEl = ranged
              ? el
              : (el?.querySelector("[class*='repliqueCharacter']") ?? el);
            srcRect = fallbackEl?.getBoundingClientRect() ?? null;
          }
          return {
            annotation: a,
            ranged,
            // relative to the tab container: scroll-invariant, the bubble follows the script
            lineTop: rect && containerRect ? rect.top - containerRect.top : 0,
            lineLeft: rect && containerRect ? rect.left - containerRect.left : 0,
            lineRight: rect && containerRect ? rect.right - containerRect.left : 0,
            sourceX:
              srcRect && containerRect
                ? srcRect.left - containerRect.left
                : rect && containerRect
                  ? rect.left - containerRect.left
                  : 0,
            sourceRight:
              srcRect && containerRect
                ? srcRect.right - containerRect.left
                : rect && containerRect
                  ? rect.right - containerRect.left
                  : 0,
            sourceY:
              srcRect && containerRect
                ? srcRect.top - containerRect.top + srcRect.height / 2
                : rect && containerRect
                  ? rect.top - containerRect.top + rect.height / 2
                  : 0,
          };
        }),
    [sortedAnnotations, activeLineIds, mounted],
  );
  useLayoutEffect(() => {
    const next: Record<string, number> = {};
    for (const [id, el] of bubbleRefs.current) next[id] = el.offsetHeight;
    setBubbleHeights((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [bubbleItems]);
  const laidOutBubbles = useMemo(() => {
    const containerRect = containerRef.current?.getBoundingClientRect();
    // the script sheet (21cm page) inside the container: bubbles go beside it
    const scriptEl = containerRef.current?.querySelector("[class*='scriptContent']");
    const scriptRect = scriptEl?.getBoundingClientRect();
    const scriptLeft = containerRect && scriptRect ? scriptRect.left - containerRect.left : 0;
    const scriptRight = containerRect && scriptRect ? scriptRect.right - containerRect.left : 0;
    const layout = layoutBubbles(
      bubbleItems.map((b) => ({
        id: b.annotation.id,
        lineTop: b.lineTop,
        height: bubbleHeights[b.annotation.id] ?? 60,
      })),
    );
    const laid = bubbleItems.map((b) => {
      const top = layout.get(b.annotation.id) ?? b.lineTop;
      const height = bubbleHeights[b.annotation.id] ?? 60;
      // bubbles sit on the LEFT of the script sheet; fall back to its right
      // when there is not enough room on the left
      let left = scriptLeft - BUBBLE_EDGE_PX - BUBBLE_W_PX;
      let side: "left" | "right" = "left";
      if (left < 0) {
        side = "right";
        left = scriptRight + BUBBLE_EDGE_PX;
      }
      // connector: from the annotated text span (ranged) or the characters line
      // (whole-line annotation) to near the TOP of the bubble, not its center
      // endpoint goes slightly INSIDE the bubble's border so the segment has
      // no sub-pixel gap; the bubble paints above the svg and covers the tip
      const bubbleEdgeX =
        side === "left"
          ? left + BUBBLE_W_PX - BUBBLE_CONNECTOR_OVERLAP_PX
          : left + BUBBLE_CONNECTOR_OVERLAP_PX;
      // start the segment at the annotated words (their near edge), or the
      // line's edge when no finer source is available
      const sourceX = side === "left" ? b.sourceX : b.sourceRight;
      const connector = {
        x1: sourceX,
        y1: b.sourceY,
        x2: bubbleEdgeX,
        y2: top + BUBBLE_CONNECTOR_TOP_PX,
      };
      return { ...b, top, height, left, side, connector };
    });
    // only the top-most bubble per (line, source) gets a link segment: several
    // whole-line annotations share the characters line as source, and several
    // annotations on the same word range share the words — their segments would
    // overlap. A whole-line annotation and a words annotation on the same line
    // have different sources, so each keeps its own segment.
    const groupKey = (b: (typeof laid)[number]) =>
      `${b.annotation.lineId}:${b.ranged ? `r${b.annotation.startChar}-${b.annotation.endChar}` : "line"}`;
    const topByGroup = new Map<string, number>();
    for (const b of laid) {
      const key = groupKey(b);
      const t = topByGroup.get(key);
      if (t === undefined || b.top < t) topByGroup.set(key, b.top);
    }
    return laid.map((b) => (b.top === topByGroup.get(groupKey(b)) ? b : { ...b, connector: null }));
  }, [bubbleItems, bubbleHeights]);
  const menuLine = lineIdForMenu ? scriptContext?.lines.get(lineIdForMenu) : undefined;
  const [menuLineContent, menuLineInfo] =
    menuLine &&
    scriptContext &&
    findLineContentForDisplay(menuLine, scriptContext.lineContents, scriptContext.lineToContents)
      ? getLineContentForDisplayWithInfo(
          menuLine,
          scriptContext.lineContents,
          scriptContext.lineToContents,
        )
      : [null, null];
  const handleShowLineMenu = (id: string) => {
    setLineIdForMenu((prev) => {
      if (prev !== id) {
        return id;
      }
      return prev ? null : id;
    });
    setShowChangeHeadingDialog(false);
    setShowChangeCharactersDialog(false);
    setShowSharedDraftsDialog(false);
    setShowPreviousVersionsDialog(false);
  };
  const handleDiscardChanges = () => {
    if (lineIdForMenu) {
      scriptEditionContext?.discardChanges(lineIdForMenu);
      closeDialogs();
    }
  };
  const handleSaveChanges = () => {
    if (lineIdForMenu) {
      scriptEditionContext?.saveChanges(lineIdForMenu);
      if (menuLineContent?.deleted) {
        setLineIdForMenu(null);
      } else {
        closeDialogs();
      }
    }
  };
  const handleSaveChangesAsNewVersion = () => {
    if (lineIdForMenu) {
      scriptEditionContext?.saveChangesAsNewVersion(lineIdForMenu);
      if (menuLineContent?.deleted) {
        setLineIdForMenu(null);
      } else {
        closeDialogs();
      }
    }
  };
  const handleSaveChangesAsSharedDraft = () => {
    if (lineIdForMenu) {
      scriptEditionContext?.saveChangesAsSharedDraft(lineIdForMenu);
      closeDialogs();
    }
  };
  const handleDeleteLine = () => {
    if (lineIdForMenu && scriptContext) {
      const line = scriptContext.lines.get(lineIdForMenu);
      if (line) {
        if (
          !findLineContentForDisplay(line, scriptContext.lineContents, scriptContext.lineToContents)
        ) {
          return; // orphan line: nothing to delete-mark (#275)
        }
        const contentWithInfo = getLineContentForDisplayWithInfo(
          line,
          scriptContext.lineContents,
          scriptContext.lineToContents,
        );
        if (contentWithInfo) {
          scriptEditionContext?.initDraft(contentWithInfo[0], undefined, true);
          closeDialogs();
        }
      }
    }
  };
  const handleChangeHeadingLevel = () => {
    setShowChangeHeadingDialog(true);
  };
  const handleChangeCharacters = () => {
    setShowChangeCharactersDialog(true);
  };
  const handleShowSharedDrafts = () => {
    setShowSharedDraftsDialog(true);
  };
  const handleShowPreviousVersions = () => {
    setShowPreviousVersionsDialog(true);
  };
  const handleDialogOK = () => {
    closeDialogs();
  };
  const closeDialogs = () => {
    setShowChangeHeadingDialog(false);
    setShowChangeCharactersDialog(false);
    setShowSharedDraftsDialog(false);
    setShowPreviousVersionsDialog(false);
    setLineIdForMenu(null);
  };
  const handleHeadingLevelChanged = (headingLevel: number) => {
    if (menuLineContent) {
      scriptEditionContext?.editLine(menuLineContent.lineId, {
        deleted: menuLineContent.deleted,
        text: menuLineContent.text ?? "",
        lineType: "heading",
        headingLevel,
      } satisfies HeadingLineEditableContent);
    }
  };
  const handleCharactersChanged = (characters: string[]) => {
    if (menuLineContent) {
      scriptEditionContext?.editLine(menuLineContent.lineId, {
        characters,
        deleted: menuLineContent.deleted,
        text: menuLineContent.text ?? "",
        lineType: "chartext",
      } satisfies CueLineEditableContent);
    }
  };
  const handleDialogOutsideClick = () => {
    closeDialogs();
  };
  const menuDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (lineIdForMenu) {
      menuDialogRef.current?.focus();
    }
  }, [lineIdForMenu]);
  const handleDeleteSharedDraft = (contentId: string) => {
    if (menuLineContent) {
      scriptEditionContext?.deleteSharedDraft(menuLineContent.lineId, contentId);
    }
  };
  const handleDeletePreviousVersion = (contentId: string) => {
    if (menuLineContent) {
      scriptEditionContext?.deletePreviousVersion(menuLineContent.lineId, contentId);
    }
  };
  const handleApplySharedDraftAsNewVersion = (sharedDraftContent: LineContent) => {
    if (menuLineContent) {
      scriptEditionContext?.applySharedDraftAsNewVersion(
        menuLineContent.lineId,
        sharedDraftContent,
      );
    }
  };
  const handleApplyPreviousVersionAsNewVersion = (previousVersion: LineContent) => {
    if (menuLineContent) {
      scriptEditionContext?.applyPreviousVersionAsNewVersion(
        menuLineContent.lineId,
        previousVersion,
      );
    }
  };
  const handleMenuBlur = () => {
    setLineIdForMenu(null);
  };
  const handleCloseSearchPanel = () => {
    setShowSearchPanel(false);
  };
  const handleCloseCharactersPanel = () => {
    setShowCharactersPanel(false);
  };
  const showModalDialog =
    menuLine &&
    (showChangeHeadingDialog ||
      showChangeCharactersDialog ||
      showSharedDraftsDialog ||
      showPreviousVersionsDialog);
  const sharedDraftContents =
    (showSharedDraftsDialog &&
      menuLine &&
      scriptContext &&
      getLineSharedDrafts(menuLine, scriptContext.lineContents, scriptContext.lineToContents)) ||
    [];
  const previousVersionsContents =
    (showPreviousVersionsDialog &&
      menuLine &&
      scriptContext &&
      getLinePreviousVersions(
        menuLine,
        scriptContext.lineContents,
        scriptContext.lineToContents,
      )) ||
    [];
  return (
    // issue 325: the sheet scrolls inside its own container so the play page
    // never scrolls; .container keeps its exact box (annotation bubble
    // geometry is measured against it) and just rides inside the scroller
    <>
      <div className={styles.sheetScroll}>
        <div
          ref={containerRef}
          className={styles.container}
          onMouseUp={handleMouseUp}
          onMouseDown={() => setSelectionAnnotate(null)}
        >
          <Script
            scriptContext={scriptContext}
            scriptEditionContext={scriptEditionContext}
            isEditable={true}
            currentLineId={currentLineId}
            onLineMenuClicked={handleShowLineMenu}
            onLineEdit={handleEdit}
            onLineDraftInit={handleInitDraft}
            onLineDraftTextEdit={handleEditLineText}
            annotationsByLine={canReadAnnotations ? byLine : undefined}
            annotationsActiveLines={activeLineIds}
            onToggleLineAnnotations={canReadAnnotations ? handleToggleLineAnnotations : undefined}
          />
          {menuLineContent && !showModalDialog ? (
            <MenuDropdown
              positionAnchorName={`--menu-anchor-${lineIdForMenu}`}
              ref={menuDialogRef}
              onBlur={handleMenuBlur}
            >
              {menuLineContent.lineType === "heading" ? (
                <Button icon="heading" onClick={handleChangeHeadingLevel}>
                  {t("lineMenu.changeHeadingLevel")}
                </Button>
              ) : null}
              {menuLineContent.lineType === "chartext" ? (
                <Button icon="characterLine" onClick={handleChangeCharacters}>
                  {t("lineMenu.changeCharacters")}
                </Button>
              ) : null}
              {canWriteAnnotations && menuLine ? (
                <Button icon="info" onClick={handleAnnotateLine}>
                  {t("lineMenu.annotate")}
                </Button>
              ) : null}
              {!menuLineContent.deleted ? (
                <Button icon="delete" onClick={handleDeleteLine}>
                  {t("lineMenu.removeLine")}
                </Button>
              ) : null}
              {menuLineInfo.hasDraft ? (
                menuLineInfo.isNewUnsaved ? (
                  <Button icon="save" onClick={handleSaveChangesAsNewVersion}>
                    {t("lineMenu.save")}
                  </Button>
                ) : (
                  <>
                    <Button icon="save" onClick={handleSaveChanges}>
                      {t("lineMenu.saveChanges")}
                    </Button>
                    <Button icon="save" onClick={handleSaveChangesAsNewVersion}>
                      {t("lineMenu.saveAsNewVersion")}
                    </Button>
                    <Button icon="save" onClick={handleSaveChangesAsSharedDraft}>
                      {t("lineMenu.saveAsSharedDraft")}
                    </Button>
                    <Button icon="clear" onClick={handleDiscardChanges}>
                      {t("lineMenu.discardChanges")}
                    </Button>
                  </>
                )
              ) : null}
              {menuLineInfo.hasPreviousVersions ? (
                <Button
                  icon="versions"
                  onClick={handleShowPreviousVersions}
                  customClassNames={[styles.previousVersionsButton]}
                  iconCustomClassNames={[styles.previousVersionsButtonIcon]}
                >
                  {t("lineMenu.showPreviousVersions")}
                </Button>
              ) : null}
              {menuLineInfo.hasSharedDraft ? (
                <Button
                  icon="user"
                  onClick={handleShowSharedDrafts}
                  customClassNames={[styles.sharedDraftsButton]}
                  iconCustomClassNames={[styles.sharedDraftsButtonIcon]}
                >
                  {t("lineMenu.showSharedDrafts")}
                </Button>
              ) : null}
            </MenuDropdown>
          ) : null}
          {annotating ? (
            <ScriptAnnotationDialog
              selection={
                annotating.startChar !== undefined && annotating.endChar !== undefined
                  ? { startChar: annotating.startChar, endChar: annotating.endChar }
                  : null
              }
              onClose={() => setAnnotating(null)}
              onSave={(text) =>
                createAnnotation.mutate({
                  uri: playUri,
                  lineId: annotating.lineId,
                  text,
                  ...(annotating.startChar !== undefined && annotating.endChar !== undefined
                    ? { startChar: annotating.startChar, endChar: annotating.endChar }
                    : {}),
                })
              }
            />
          ) : null}
          {deletingAnnotation ? (
            <Dialog
              title={t("annotations.deleteTitle")}
              icon="delete"
              onBackdropClick={() => setDeletingAnnotation(null)}
              actions={
                <>
                  <Button onClick={() => setDeletingAnnotation(null)}>
                    {t("annotations.cancel")}
                  </Button>
                  <Button
                    customClassNames={[styles.dangerButton]}
                    onClick={() => {
                      deleteAnnotation.mutate({
                        uri: playUri,
                        annotationId: deletingAnnotation.id,
                      });
                      setDeletingAnnotation(null);
                    }}
                  >
                    {t("annotations.confirmDelete")}
                  </Button>
                </>
              }
            >
              <p>{t("annotations.deleteConfirm")}</p>
            </Dialog>
          ) : null}
          {/* issue 325: no bubbles on narrow screens — annotations are listed in
          the annotations panel instead */}
          {canReadAnnotations && !isNarrow
            ? laidOutBubbles.map((b) => (
                <div
                  key={b.annotation.id}
                  ref={(el) => {
                    if (el) bubbleRefs.current.set(b.annotation.id, el);
                    else bubbleRefs.current.delete(b.annotation.id);
                  }}
                  className={styles.annotationBubble}
                  style={{ top: b.top, left: b.left }}
                >
                  <div className={styles.annotationBubbleText}>{b.annotation.text}</div>
                  <div className={styles.annotationBubbleMeta}>
                    {b.annotation.createdDate.toLocaleDateString()}{" "}
                    {b.annotation.createdDate.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                  <div className={styles.annotationBubbleAuthor}>{b.annotation.authorName}</div>
                  {canDeleteAnnotations ? (
                    <button
                      type="button"
                      className={styles.annotationBubbleDelete}
                      title={t("annotations.delete")}
                      aria-label={t("annotations.delete")}
                      onClick={() => setDeletingAnnotation(b.annotation)}
                    >
                      <Icon
                        value="delete"
                        size="small"
                        mode="primary"
                        customClassNames={[styles.annotationBubbleDeleteIcon]}
                      />
                    </button>
                  ) : null}
                </div>
              ))
            : null}
          {canReadAnnotations && !isNarrow ? (
            <svg className={styles.annotationConnectors}>
              {laidOutBubbles.map((b) =>
                b.connector ? (
                  <line
                    key={b.annotation.id}
                    x1={b.connector.x1}
                    y1={b.connector.y1}
                    x2={b.connector.x2}
                    y2={b.connector.y2}
                  />
                ) : null,
              )}
            </svg>
          ) : null}
          {selectionAnnotate ? (
            <div
              className={styles.selectionAnnotateBtn}
              style={{ left: selectionAnnotate.x, top: selectionAnnotate.y }}
              // keep the container's onMouseDown (which clears the selection
              // popup) from unmounting the button before its onClick fires
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Button
                icon="info"
                onClick={() => {
                  setAnnotating({
                    lineId: selectionAnnotate.lineId,
                    startChar: selectionAnnotate.startChar,
                    endChar: selectionAnnotate.endChar,
                  });
                  setSelectionAnnotate(null);
                }}
              >
                {t("lineMenu.annotate")}
              </Button>
            </div>
          ) : null}
          {showModalDialog && menuLineContent ? (
            <div className={styles.modalContainer} onClick={handleDialogOutsideClick}>
              {showChangeHeadingDialog ? (
                <ScriptChangeHeadingDialog
                  onOK={handleDialogOK}
                  lineContent={menuLineContent}
                  onHeadingLevelChange={handleHeadingLevelChanged}
                />
              ) : showChangeCharactersDialog ? (
                <ScriptChangeCharactersDialog
                  onOK={handleDialogOK}
                  lineContent={menuLineContent}
                  characters={scriptContext?.characters ?? {}}
                  onCharactersChange={handleCharactersChanged}
                />
              ) : showPreviousVersionsDialog || showSharedDraftsDialog ? (
                <ScriptLineVersionsDialog
                  currentContent={menuLineContent}
                  line={menuLine}
                  lineInfo={menuLineInfo}
                  characters={scriptContext?.characters ?? {}}
                  sharedDraftContents={sharedDraftContents}
                  previousVersionsContents={previousVersionsContents}
                  onOK={handleDialogOK}
                  onDeleteSharedDraft={handleDeleteSharedDraft}
                  onDeletePreviousVersion={handleDeletePreviousVersion}
                  onApplySharedDraftAsNewVersion={handleApplySharedDraftAsNewVersion}
                  onApplyPreviousVersionAsNewVersion={handleApplyPreviousVersionAsNewVersion}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {/* issue 325: the panels are fixed overlays (bottom sheet on phones,
        dock on desktop) — keep them outside the sheet scroll container */}
      <SidePanels
        panels={scriptPanels}
        dockClassName={styles.panelsContainer}
        dockLeftClassName={styles.panelsContainerLeft}
        overlayClassName={styles.panelsFloating}
        /* issue 325: on phones the panels render as a bottom sheet (the
           panelsContainer media query styles it), not as floating panels */
        sheetMode={isNarrow}
        sheetClassName={styles.panelsContainer}
        slots={[
          {
            id: "search",
            title: t("panels.search"),
            icon: "search" as const,
            el: <ScriptSearchPanel onClose={handleCloseSearchPanel} />,
          },
          {
            id: "characters",
            title: t("panels.characters"),
            icon: "characterLine" as const,
            el: (
              <ScriptCharactersPanel
                onClose={handleCloseCharactersPanel}
                characters={scriptContext?.characters ?? {}}
              />
            ),
          },
          {
            id: "annotations",
            title: t("panels.annotations"),
            icon: "info" as const,
            el: (
              <ScriptAnnotationsPanel
                count={sortedAnnotations.length}
                showAll={showAllAnnotations}
                onToggleShowAll={handleToggleShowAll}
                onPrevious={jumpToPreviousAnnotation}
                onNext={jumpToNextAnnotation}
                onClose={() => setShowAnnotationsPanel(false)}
                items={activeAnnotationItems}
                onSelectItem={(lineId) =>
                  document
                    .getElementById(`script-line-${lineId}`)
                    ?.scrollIntoView({ block: "center" })
                }
              />
            ),
          },
        ]}
      />
    </>
  );
}

export default ScriptTab;
