import { Navigate, Route, Routes, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import { StagingNotesProvider, useStagingNotes } from "./staging-notes.context";
import { StagingNotesMenu } from "./staging-notes-menu.component";
import { StagingNotesPage } from "./staging-notes-page.component";
import styles from "./staging-notes.module.css";

/** Index of the notes tab: redirect to the Home page (or the first page). */
function IndexRedirect() {
  const { tree } = useStagingNotes();
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const base = `/plays/edit/${uri}/staging-notes`;
  const home = tree.find((n) => n.slug === "home") ?? tree[0];
  if (!home) return <Navigate to={base} replace />;
  return <Navigate to={`${base}/${home.slug}`} replace />;
}

/**
 * The "Staging notes" tab (#320): Notion-like knowledge base — menu on the
 * left (nested numbered lists of icon-suffixed links), current page on the
 * right at /plays/edit/:uri/staging-notes/:slug.
 */
export default function StagingNotesTab() {
  const { t } = useTranslation("stagingNotes");
  const params = useParams();
  const uri = params[PLAY_URI_PARAM];
  if (!uri) return null;
  return (
    <StagingNotesProvider uri={uri}>
      <div className={styles.tab}>
        <StagingNotesMenu />
        <main className={styles.main} aria-label={t("tab.ariaLabel")}>
          <Routes>
            <Route index element={<IndexRedirect />} />
            <Route path=":slug" element={<StagingNotesPage />} />
          </Routes>
        </main>
      </div>
    </StagingNotesProvider>
  );
}
