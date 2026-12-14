import { useMemo, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { NavLink, useParams } from "react-router";
import classNames from "classnames";
import { useTRPC } from "../../trpc";
import { useRegisterStatusBarSaveState } from "../../components/status-bar.context";
import DotsLoader from "../../components/dots-loader.component";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import { useStagingNotes } from "./staging-notes.context";
import { NotesEditor } from "./notes-editor.component";
import type { EditorJsDocument } from "./staging-notes.models.ts";
import styles from "./staging-notes.module.css";

type Block = { id?: string; type: string; data: Record<string, unknown> };

/** Ensure the document starts with the title (level-1 header) + description blocks. */
function withMetaBlocks(
  content: EditorJsDocument,
  title: string,
  description: string,
): EditorJsDocument {
  const blocks = [...(content.blocks as Block[])];
  if (blocks[0]?.type !== "header" || String(blocks[0].data?.level) !== "1") {
    blocks.unshift({ id: crypto.randomUUID(), type: "header", data: { text: title, level: 1 } });
  }
  if (blocks[1]?.type !== "paragraph") {
    blocks.splice(1, 0, {
      id: crypto.randomUUID(),
      type: "paragraph",
      data: { text: description },
    });
  }
  return { ...content, blocks };
}

export function StagingNotesPage() {
  const { t } = useTranslation("stagingNotes");
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const slug = params.slug ?? "";
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { canAdmin, updatePage } = useStagingNotes();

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
  const metaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // report this page's save state to the status bar's dedicated slot (#290)
  useRegisterStatusBarSaveState("staging-notes", {
    saving: saveMutation.isPending,
    saveError: saveMutation.error ? String(saveMutation.error.message ?? saveMutation.error) : null,
    lastSavedAt: page?.lastModifiedDate ?? null,
    unsaved: false,
  });

  const editorContent = useMemo(() => {
    if (!page) return null;
    return withMetaBlocks(page.content, page.title, page.description);
  }, [page]);

  if (query.isLoading) {
    return (
      <div className={styles.page}>
        <div
          className={classNames(styles.editorHolder, styles.loading)}
          role="status"
          aria-label={t("page.loading")}
        >
          <DotsLoader size="xlarge" />
        </div>
      </div>
    );
  }
  if (query.isError || !page || !editorContent) {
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

  // admin-only metadata sync: title/description live in the content blocks
  const handleMetaChange = (title: string, description: string) => {
    if (!canAdmin) return;
    if (metaTimerRef.current) clearTimeout(metaTimerRef.current);
    metaTimerRef.current = setTimeout(() => {
      void updatePage(page.id, { title, description });
    }, 800);
  };

  return (
    <div className={styles.page}>
      <NotesEditor
        key={page.id}
        uri={uri}
        initialContent={editorContent}
        readOnly={!canWrite}
        onSave={handleSave}
        onMetaChange={canAdmin ? handleMetaChange : undefined}
      />
    </div>
  );
}
