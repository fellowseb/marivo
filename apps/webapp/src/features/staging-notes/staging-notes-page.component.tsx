import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { NavLink, useParams } from "react-router";
import { useTRPC } from "../../trpc";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import { useStagingNotes } from "./staging-notes.context";
import { NotesEditor } from "./notes-editor.component";
import type { EditorJsDocument } from "./staging-notes.models.ts";
import styles from "./staging-notes.module.css";

export function StagingNotesPage() {
  const { t, i18n } = useTranslation("stagingNotes");
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const slug = params.slug ?? "";
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { pages } = useStagingNotes();

  const query = useQuery(trpc.stagingNotes.getPage.queryOptions({ uri, slug }));
  const saveMutation = useMutation(
    trpc.stagingNotes.savePageContent.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: trpc.stagingNotes.getPage.queryKey({ uri, slug }),
        });
      },
    }),
  );

  const page = query.data?.page;
  const canWrite = query.data?.canWrite ?? false;

  const menuEntry = useMemo(() => pages.find((p) => p.slug === slug), [pages, slug]);

  if (query.isLoading) return <div className={styles.page} />;
  if (query.isError || !page) {
    return (
      <div className={styles.page}>
        <p>{t("page.notFound")}</p>
        <p>
          <NavLink to={`/plays/edit/${uri}/staging-notes`}>{t("page.backToMenu")}</NavLink>
        </p>
      </div>
    );
  }

  const handleSave = (doc: EditorJsDocument) => {
    saveMutation.mutate({ uri, pageId: page.id, content: doc });
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>{page.title}</h1>
        {page.description ? <p className={styles.pageDescription}>{page.description}</p> : null}
        <p className={styles.pageMeta}>
          {t("page.lastModified", {
            date: page.lastModifiedDate.toLocaleString(i18n.language),
          })}
          {menuEntry?.archived ? ` · ${t("page.archivedBadge")}` : ""}
        </p>
      </header>
      <NotesEditor initialContent={page.content} readOnly={!canWrite} onSave={handleSave} />
    </div>
  );
}
