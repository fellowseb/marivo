import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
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
} from "../script/script.utils";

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
  const { setShowSearchPanel, setShowNavigatePanel, setShowCharactersPanel } =
    useScriptTabToolbarContext();
  const scriptPanels = useScriptPanels();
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
    <div className={styles.container}>
      <Script
        scriptContext={scriptContext}
        scriptEditionContext={scriptEditionContext}
        isEditable={true}
        onLineMenuClicked={handleShowLineMenu}
        onLineEdit={handleEdit}
        onLineDraftInit={handleInitDraft}
        onLineDraftTextEdit={handleEditLineText}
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
        ]}
      />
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
