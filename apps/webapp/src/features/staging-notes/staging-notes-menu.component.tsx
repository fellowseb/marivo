import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router";
import Icon, { type IconValue } from "../../components/icon.component";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import { usePlayContext } from "../play-admin/play.context";
import { useStagingNotes } from "./staging-notes.context";
import { countDescendants, type NotesTreeNode } from "./staging-notes.models.ts";
import styles from "./staging-notes.module.css";

function MenuNode(props: { node: NotesTreeNode }) {
  const { t } = useTranslation("stagingNotes");
  const { uri, pages, canAdmin, deletePage, updatePage } = useStagingNotes();
  const navigate = useNavigate();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const descendants = countDescendants(pages, props.node.id);
  const base = `/plays/edit/${uri}/staging-notes`;

  const handleDelete = async () => {
    await deletePage(props.node.id);
    setConfirmingDelete(false);
    navigate(base);
  };

  // the builtin Archived section (root page with the reserved slug)
  const archivedRoot = pages.find((p) => p.slug === "archived" && !p.parentId);

  const nextPosition = (parentId: string | null) =>
    pages
      .filter((p) => (p.parentId ?? null) === parentId)
      .reduce((max, p) => Math.max(max, p.position + 1), 0);

  // archiving moves the page (children follow) under the Archived section;
  // restoring moves it back to the root of the menu
  const handleArchiveToggle = () => {
    if (props.node.archived) {
      void updatePage(props.node.id, {
        archived: false,
        parentId: null,
        position: nextPosition(null),
      });
    } else {
      void updatePage(props.node.id, {
        archived: true,
        parentId: archivedRoot?.id ?? null,
        position: nextPosition(archivedRoot?.id ?? null),
      });
    }
  };

  return (
    <li className={styles.menuItem}>
      <div className={styles.menuRow}>
        <NavLink
          to={`${base}/${props.node.slug}`}
          className={({ isActive }) =>
            isActive ? `${styles.menuLink} ${styles.menuLinkActive}` : styles.menuLink
          }
          title={props.node.description}
        >
          <Icon value={props.node.icon as IconValue} size="small" mode="primary" />
          <span className={styles.menuTitle}>{props.node.title}</span>
        </NavLink>
        {canAdmin ? (
          <span className={styles.menuActions}>
            <Button
              size="small"
              icon={props.node.archived ? "undo" : "archive"}
              onClick={handleArchiveToggle}
            />
            <Button size="small" icon="delete" onClick={() => setConfirmingDelete(true)} />
          </span>
        ) : null}
      </div>
      {props.node.children.length > 0 ? (
        <ol className={styles.menuList}>
          {props.node.children.map((child) => (
            <MenuNode key={child.id} node={child} />
          ))}
        </ol>
      ) : null}
      {confirmingDelete ? (
        <Dialog
          title={t("menu.deleteTitle", { title: props.node.title })}
          icon="delete"
          onBackdropClick={() => setConfirmingDelete(false)}
          actions={
            <>
              <Button onClick={() => setConfirmingDelete(false)}>{t("menu.deleteCancel")}</Button>
              <Button customClassNames={[styles.dangerButton]} onClick={() => void handleDelete()}>
                {t("menu.deleteConfirm")}
              </Button>
            </>
          }
        >
          <p>
            {descendants > 0
              ? t("menu.deleteWarningWithChildren", { count: descendants })
              : t("menu.deleteWarning")}
          </p>
        </Dialog>
      ) : null}
    </li>
  );
}

export function StagingNotesMenu() {
  const { t } = useTranslation("stagingNotes");
  const { tree, canAdmin, createPage } = useStagingNotes();
  const navigate = useNavigate();
  const playContext = usePlayContext();
  const uri = playContext?.dataOr(undefined)?.details.uri ?? "";
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [listCollapsed, setListCollapsed] = useState(false);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    const slug = await createPage({ title: newTitle.trim() });
    setCreating(false);
    setNewTitle("");
    if (slug) navigate(`/plays/edit/${uri}/staging-notes/${slug}`);
  };

  // the Archived page is not a normal menu entry: it is rendered as a
  // separate section header (like "Pages") holding the archived pages.
  // Only admins see it (the server already filters the subtree for others).
  const archivedRoot = canAdmin
    ? tree.find((n) => n.slug === "archived" && !n.parentId && n.archived)
    : undefined;
  const visibleTree = tree.filter((n) => n !== archivedRoot);

  return (
    <nav className={styles.menu} aria-label={t("menu.ariaLabel")}>
      <div className={styles.menuHeader}>
        <button
          type="button"
          className={styles.menuHeaderToggle}
          aria-expanded={!listCollapsed}
          aria-label={listCollapsed ? t("menu.expandList") : t("menu.collapseList")}
          title={listCollapsed ? t("menu.expandList") : t("menu.collapseList")}
          onClick={() => setListCollapsed((v) => !v)}
        >
          <Icon
            value="triangleDown"
            size="small"
            mode="primary"
            customClassNames={[
              styles.menuHeaderToggleIcon,
              ...(listCollapsed ? [styles.menuHeaderToggleIconCollapsed] : []),
            ]}
          />
          <span className={styles.menuHeaderTitle}>{t("menu.title")}</span>
        </button>
        {canAdmin ? (
          <Button
            size="small"
            icon="new"
            ariaLabel={t("menu.newPage")}
            onClick={() => setCreating((v) => !v)}
          />
        ) : null}
      </div>
      {creating ? (
        <div className={styles.createRow}>
          <input
            className={styles.createInput}
            value={newTitle}
            placeholder={t("menu.newPagePlaceholder")}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreate();
              if (e.key === "Escape") setCreating(false);
            }}
            autoFocus
          />
          <Button size="small" onClick={() => void handleCreate()}>
            {t("menu.create")}
          </Button>
        </div>
      ) : null}
      {listCollapsed ? null : (
        <>
          <ol className={styles.menuList}>
            {visibleTree.map((node) => (
              <MenuNode key={node.id} node={node} />
            ))}
          </ol>
          {archivedRoot ? (
            <>
              <div className={styles.menuSectionHeader}>
                <span className={styles.menuHeaderTitle}>{t("menu.archivedSection")}</span>
              </div>
              <ol className={styles.menuList}>
                {archivedRoot.children.map((child) => (
                  <MenuNode key={child.id} node={child} />
                ))}
              </ol>
            </>
          ) : null}
        </>
      )}
    </nav>
  );
}
