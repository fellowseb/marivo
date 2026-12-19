import { useTranslation } from "react-i18next";
import classNames from "classnames";
import { formatDistanceToNow } from "date-fns";
import { type KeyboardEvent } from "react";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import CollapsibleSection from "../../components/collapsible-section.component";
import { usePlayContext } from "../play-admin/play.context";
import ScriptLine from "../script/script-line.component";
import type { Line, LineContent, LineInfo } from "../script/script.models";
import styles from "./script-line-versions-dialog.module.css";

interface LineVersionHeaderProps {
  collapsed: boolean;
  authorUsername: string;
  participants: { [username: string]: { fullName: string } };
  lastModifiedDate: Date;
  version: number | null;
}

const Header = ({
  authorUsername,
  participants,
  lastModifiedDate,
  collapsed,
  version,
}: LineVersionHeaderProps) => {
  const { t } = useTranslation("script");
  return (
    <div className={styles.lineVersionHeader}>
      <div
        className={classNames({
          [styles.lineVersionHeaderArrowCollapsed]: collapsed,
          [styles.lineVersionHeaderArrowExpanded]: !collapsed,
        })}
      >
        ▶
      </div>
      <span>
        {version != null ? `v${version} by ` : `by `}
        <strong>
          {authorUsername
            ? `${participants[authorUsername]?.fullName ?? ""} (@${authorUsername})`
            : t("versions.someone")}
        </strong>
        , {formatDistanceToNow(lastModifiedDate)} ago
      </span>
    </div>
  );
};

interface LineVersionProps {
  onApplyAsNewVersion?: () => void;
  onDelete?: () => void;
  participants: { [username: string]: { fullName: string } };
  content: LineContent;
  line: Line;
  lineInfo: LineInfo;
  characters: { [id: string]: string };
  hideActions?: boolean;
  collapsed?: boolean;
}

function LineVersion(props: LineVersionProps) {
  const { t } = useTranslation("script");
  const {
    participants,
    content: { authorUsername, lastModifiedDate, version },
  } = props;
  const handleApplyAsNewVersionClick = () => {
    props.onApplyAsNewVersion?.();
  };
  const handleDeleteClick = () => {
    props.onDelete?.();
  };
  return (
    <CollapsibleSection
      Header={
        <Header
          participants={participants}
          authorUsername={authorUsername}
          lastModifiedDate={lastModifiedDate}
          collapsed={true}
          version={version}
        />
      }
      HeaderExpanded={
        <Header
          participants={participants}
          authorUsername={authorUsername}
          lastModifiedDate={lastModifiedDate}
          collapsed={false}
          version={version}
        />
      }
      collapsed={props.collapsed}
    >
      <div className={styles.lineVersionContent}>
        <ScriptLine
          line={props.line}
          content={props.content}
          lineInfo={props.lineInfo}
          isEditable={false}
          characters={props.characters}
        />
        {!props.hideActions ? (
          <div className={styles.lineVersionActions}>
            <Button icon="accept" onClick={handleApplyAsNewVersionClick}>
              {t("versions.applyAsNewVersion")}
            </Button>
            <Button icon="delete" onClick={handleDeleteClick}>
              {t("versions.delete")}
            </Button>
          </div>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}

interface ScriptLineVersionsDialogProps {
  onOK: () => void;
  onApplyPreviousVersionAsNewVersion?: (previousVersion: LineContent) => void;
  onDeletePreviousVersion?: (contentId: string) => void;
  onApplySharedDraftAsNewVersion?: (sharedDraft: LineContent) => void;
  onDeleteSharedDraft?: (contentId: string) => void;
  line: Line;
  lineInfo: LineInfo;
  currentContent: LineContent;
  sharedDraftContents: LineContent[];
  previousVersionsContents: LineContent[];
  characters: { [id: string]: string };
}

export function ScriptLineVersionsDialog(props: ScriptLineVersionsDialogProps) {
  const { t } = useTranslation("script");
  const playResult = usePlayContext();
  const handleOkClick = () => {
    props.onOK();
  };
  const handleKeyUp = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      props.onOK();
    }
  };
  const handleApplyPreviousVersionAsNewVersion = (previousVersion: LineContent) => () => {
    props.onApplyPreviousVersionAsNewVersion?.(previousVersion);
  };
  const handleDeletePreviousVersion = (contentId: string) => () => {
    props.onDeletePreviousVersion?.(contentId);
  };
  const handleApplySharedDraftAsNewVersion = (sharedDraft: LineContent) => () => {
    props.onApplySharedDraftAsNewVersion?.(sharedDraft);
  };
  const handleDeleteSharedDraft = (contentId: string) => () => {
    props.onDeleteSharedDraft?.(contentId);
  };
  if (!playResult) {
    return null;
  }
  const sortedSharedDrafts = props.sharedDraftContents.sort(
    (lhs, rhs) => rhs.lastModifiedDate.getTime() - lhs.lastModifiedDate.getTime(),
  );
  return (
    <Dialog
      title={t("versions.title", {
        kind:
          props.line.type === "heading"
            ? t("versions.kind.heading")
            : props.line.type === "chartext"
              ? t("versions.kind.cue")
              : t("versions.kind.freetext"),
      })}
      actions={
        <Button icon="accept" onClick={handleOkClick} autoFocus={true}>
          {t("versions.ok")}
        </Button>
      }
      onKeyUp={handleKeyUp}
      onBackdropClick={props.onOK}
      customClassNames={[styles.dialog]}
    >
      <div className={styles.body}>
        <h2 className={styles.sectionTitle}>{t("versions.current")}</h2>
        <div className={styles.contentContainer}>
          <LineVersion
            participants={playResult.dataOrThrow().participants}
            content={props.currentContent}
            characters={props.characters}
            lineInfo={props.lineInfo}
            line={props.line}
            hideActions={true}
            collapsed={false}
          />
        </div>
        <h2 className={styles.sectionTitle}>{t("versions.previous")}</h2>
        <div className={styles.contentContainer}>
          {(props.previousVersionsContents?.length ?? 0 > 0) ? (
            props.previousVersionsContents.map((sharedContent) => {
              return (
                <LineVersion
                  key={sharedContent.id}
                  participants={playResult.dataOrThrow().participants}
                  content={sharedContent}
                  characters={props.characters}
                  lineInfo={props.lineInfo}
                  line={props.line}
                  onApplyAsNewVersion={handleApplyPreviousVersionAsNewVersion(sharedContent)}
                  onDelete={handleDeletePreviousVersion(sharedContent.id)}
                />
              );
            })
          ) : (
            <span>{t("versions.noPrevious")}</span>
          )}
        </div>
        <h2 className={styles.sectionTitle}>{t("versions.sharedDrafts")}</h2>
        <div className={styles.contentContainer}>
          {(sortedSharedDrafts?.length ?? 0 > 0) ? (
            sortedSharedDrafts.map((sharedContent) => {
              return (
                <LineVersion
                  key={sharedContent.id}
                  participants={playResult.dataOrThrow().participants}
                  content={sharedContent}
                  characters={props.characters}
                  lineInfo={props.lineInfo}
                  line={props.line}
                  onApplyAsNewVersion={handleApplySharedDraftAsNewVersion(sharedContent)}
                  onDelete={handleDeleteSharedDraft(sharedContent.id)}
                />
              );
            })
          ) : (
            <span>{t("versions.noSharedDrafts")}</span>
          )}
        </div>
      </div>
    </Dialog>
  );
}
