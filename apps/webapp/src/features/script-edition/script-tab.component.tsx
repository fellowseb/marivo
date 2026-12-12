import { useTranslation } from "react-i18next";
import classNames from "classnames";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "../../components/button.component";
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
import ScriptNavigatePanel from "./script-navigate-panel.component";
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
  selectionToRange,
  sortAnnotationsByLineOrder,
} from "../script/script-annotations.lib";
import { usePlayContext } from "../play-admin/play.context";
import { useTRPC } from "../../trpc";
import ScriptAnnotationDialog from "./script-annotation-dialog.component";
import ScriptAnnotationsPanel from "./script-annotations-panel.component";

function ScriptTab() {
  const { t } = useTranslation("script");
  const scriptContext = useScriptContext();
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
  const {
    setShowSearchPanel,
    setShowNavigatePanel,
    setShowCharactersPanel,
    setShowAnnotationsPanel,
  } = useScriptTabToolbarContext();
  const scriptPanels = useScriptPanels();

  // --- inline annotations (#310) ---
  const playContext = usePlayContext();
  const playUri = playContext?.dataOr(undefined)?.details.uri ?? "";
  const playPermissions = playContext?.dataOr(undefined)?.permissions;
  const canReadAnnotations = playPermissions?.annotationsRead === true;
  const canWriteAnnotations = playPermissions?.annotationsWrite === true;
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
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [showAllAnnotations, setShowAllAnnotations] = useState(
    () => localStorage.getItem("marivo:script-annotations-show-all") === "1",
  );
  const [navIndex, setNavIndex] = useState(-1);
  const [selectionAnnotate, setSelectionAnnotate] = useState<{
    lineId: string;
    startChar: number;
    endChar: number;
    x: number;
    y: number;
  } | null>(null);
  // re-render on scroll so fixed-position bubbles follow their lines
  const [, setScrollTick] = useState(0);
  useEffect(() => {
    const onScroll = () => setScrollTick((t) => t + 1);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleToggleShowAll = (v: boolean) => {
    setShowAllAnnotations(v);
    localStorage.setItem("marivo:script-annotations-show-all", v ? "1" : "0");
  };
  const handleToggleLineAnnotations = (lineId: string) => {
    setOpenLineId((prev) => (prev === lineId ? null : lineId));
  };
  const jumpToAnnotation = (index: number) => {
    if (sortedAnnotations.length === 0) return;
    const i = (index + sortedAnnotations.length) % sortedAnnotations.length;
    setNavIndex(i);
    const a = sortedAnnotations[i];
    setOpenLineId(a.lineId);
    document.getElementById(`script-line-${a.lineId}`)?.scrollIntoView({ block: "center" });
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
    if (showAllAnnotations) return new Set(annotations.map((a) => a.lineId));
    return openLineId ? new Set([openLineId]) : new Set<string>();
  }, [canReadAnnotations, showAllAnnotations, annotations, openLineId]);
  const visibleAnnotations = useMemo(
    () =>
      sortedAnnotations
        .filter((a) => activeLineIds.has(a.lineId))
        .map((a) => {
          const el = document.getElementById(`script-line-${a.lineId}`);
          const rect = el?.getBoundingClientRect();
          const lineRight = rect?.right ?? window.innerWidth / 2;
          return {
            annotation: a,
            // bubble on the right of the page, or on the left when the line is on the right half
            side: lineRight > window.innerWidth / 2 ? "right" : "left",
            top: rect?.top ?? 0,
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedAnnotations, activeLineIds],
  );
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
  const handleCloseNavigatePanel = () => {
    setShowNavigatePanel(false);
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
    <div
      className={styles.container}
      onMouseUp={handleMouseUp}
      onMouseDown={() => setSelectionAnnotate(null)}
    >
      <Script
        scriptContext={scriptContext}
        scriptEditionContext={scriptEditionContext}
        isEditable={true}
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
      <SidePanels
        panels={scriptPanels}
        dockClassName={styles.panelsContainer}
        dockLeftClassName={styles.panelsContainerLeft}
        overlayClassName={styles.panelsFloating}
        slots={[
          {
            id: "search",
            el: <ScriptSearchPanel onClose={handleCloseSearchPanel} />,
          },
          {
            id: "navigate",
            el: (
              <ScriptNavigatePanel
                onClose={handleCloseNavigatePanel}
                outline={scriptContext?.outline ?? []}
              />
            ),
          },
          {
            id: "characters",
            el: (
              <ScriptCharactersPanel
                onClose={handleCloseCharactersPanel}
                characters={scriptContext?.characters ?? {}}
              />
            ),
          },
          {
            id: "annotations",
            el: (
              <ScriptAnnotationsPanel
                count={sortedAnnotations.length}
                showAll={showAllAnnotations}
                onToggleShowAll={handleToggleShowAll}
                currentIndex={navIndex}
                onPrevious={() => jumpToAnnotation(navIndex - 1)}
                onNext={() => jumpToAnnotation(navIndex + 1)}
                onClose={() => setShowAnnotationsPanel(false)}
              />
            ),
          },
        ]}
      />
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
      {canReadAnnotations
        ? visibleAnnotations.map(({ annotation: a, side, top }) => (
            <div
              key={a.id}
              className={classNames(
                styles.annotationBubble,
                side === "left" ? styles.annotationBubbleLeft : styles.annotationBubbleRight,
              )}
              style={{ top }}
            >
              <div className={styles.annotationBubbleText}>{a.text}</div>
              <div className={styles.annotationBubbleMeta}>
                {a.createdDate.toLocaleDateString()}{" "}
                {a.createdDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
            </div>
          ))
        : null}
      {selectionAnnotate ? (
        <div
          className={styles.selectionAnnotateBtn}
          style={{ left: selectionAnnotate.x, top: selectionAnnotate.y }}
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
  );
}

export default ScriptTab;
