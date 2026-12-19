import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Route, Routes, useNavigate, useParams } from "react-router";
import { HeaderBreadcrumbs } from "../../layouts/header.component";
import PlayPageLayout from "../../layouts/play-page-layout.component";
import DotsLoader from "../../components/dots-loader.component";
import PageNotFound from "../../components/page-not-found.component";
import ErrorBoundary from "../../components/error-boundary.component";
import { TitleTab } from "../../components/title-tab.component";
import ScriptTab from "../script-edition/script-tab.component";
import MemorizeTab from "../lines-memorization/memorize-tab.component";
import PlaySettingsTab from "../play-settings/play-settings-tab.component";
import PlanningTab from "../planning/planning-tab.component";
import BlockingTab from "../blocking/blocking-tab.component";
import StagingNotesTab from "../staging-notes/staging-notes-tab.component";
import { ScriptContextProvider } from "../script/script.context.tsx";
import { ScriptEditionContextProvider } from "../script/script-edition.context.tsx";
import { ScriptUndoRedoContextProvider } from "../script/script-undo-redo.context.tsx";
import { ScriptTabToolbarContextProvider } from "../script-edition/script-tab-toolbar.context.tsx";
import { BlockingTabToolbarContextProvider } from "../blocking/blocking-tab-toolbar.context.tsx";
import PermissionProtected, { checkPermission } from "./permission-protected.component";
import { PlayContextProvider, usePlayContext, type PlayContextResult } from "./play.context";

function PlayPageTitle() {
  const play = usePlayContext();
  if (play === null) {
    // This shouldn't happen with suspense queries, but keep as fallback
    return <DotsLoader />;
  }
  return play.match({
    success({ details }) {
      return <TitleTab title={details.title} />;
    },
    failure() {
      return <>{"?"}</>;
    },
  });
}

export function PlayPageBreadcrumbs() {
  const { t } = useTranslation("layout");
  return (
    <HeaderBreadcrumbs
      key="plays"
      crumbs={[
        <NavLink
          to={{
            pathname: "/plays",
          }}
        >
          {t("myPlays")}
        </NavLink>,
        <PlayPageTitle />,
      ]}
    />
  );
}

export const PLAY_URI_PARAM = "uri";
export const PLAY_ROUTE_BASE = `/plays/edit/:${PLAY_URI_PARAM}`;
export const PLAY_SUB_ROUTES_PATHS = Object.freeze({
  script: "script",
  stagingNotes: "staging-notes",
  blocking: "blocking",
  memorize: "memorize",
  planning: "planning",
  settings: "settings",
});

type ValuesOf<T> = T extends Record<string | number, infer V> ? V : unknown;

export type PlaySubPath = ValuesOf<typeof PLAY_SUB_ROUTES_PATHS>;

export function isPlaySubpath(subpath: string): subpath is PlaySubPath {
  return Object.values(PLAY_SUB_ROUTES_PATHS).includes(subpath as PlaySubPath);
}

export function useNavigateToDefaultPlaySubpath(
  playContext: PlayContextResult,
  opts: { activate: boolean; fromIndex: boolean },
) {
  let redirection: PlaySubPath | undefined;
  for (const key in PLAY_SUB_ROUTES_PATHS) {
    const subpath = PLAY_SUB_ROUTES_PATHS[key as keyof typeof PLAY_SUB_ROUTES_PATHS];
    if (checkPermission(playContext?.dataOr(undefined)?.permissions, subpath)) {
      redirection = subpath;
      break;
    }
  }
  const navigate = useNavigate();
  useEffect(() => {
    if (opts.activate && playContext) {
      // replace (not push): these are automatic redirects, so the intermediate
      // URL must not stay in history — otherwise "back" lands on it and the
      // redirect bounces the user forward again (dead back button)
      if (redirection) {
        navigate(
          {
            pathname: `${opts.fromIndex ? "." : ".."}/${redirection}`,
          },
          { relative: "path", replace: true },
        );
      } else {
        navigate(
          {
            pathname: "/",
          },
          { replace: true },
        );
      }
    }
  }, [playContext, redirection, opts.activate, opts.fromIndex]);
}

function NavigateToDefaultSubpath() {
  const playContext = usePlayContext();
  useNavigateToDefaultPlaySubpath(playContext, {
    activate: true,
    fromIndex: true,
  });
  return (
    <div
      style={{
        flex: "1",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <DotsLoader size="xlarge" />
    </div>
  );
}

function PlayPage() {
  const params = useParams();
  const uri = params[PLAY_URI_PARAM];
  if (!uri) {
    return null;
  }
  return (
    <ErrorBoundary fallback={<PageNotFound />}>
      <PlayContextProvider uri={uri}>
        <ScriptTabToolbarContextProvider>
          <BlockingTabToolbarContextProvider>
            <ScriptUndoRedoContextProvider>
              <PlayPageLayout>
                <ScriptContextProvider uri={uri} from="play">
                  <Routes>
                    <Route
                      path={PLAY_SUB_ROUTES_PATHS.script}
                      element={
                        <PermissionProtected>
                          <ScriptEditionContextProvider uri={uri} from="play">
                            <ScriptTab />
                          </ScriptEditionContextProvider>
                        </PermissionProtected>
                      }
                    />
                    <Route
                      path={`${PLAY_SUB_ROUTES_PATHS.stagingNotes}/*`}
                      element={
                        <PermissionProtected>
                          <StagingNotesTab />
                        </PermissionProtected>
                      }
                    />
                    <Route
                      path={PLAY_SUB_ROUTES_PATHS.blocking}
                      element={
                        <PermissionProtected>
                          <BlockingTab />
                        </PermissionProtected>
                      }
                    />
                    <Route
                      path={PLAY_SUB_ROUTES_PATHS.memorize}
                      element={
                        <PermissionProtected>
                          <MemorizeTab />
                        </PermissionProtected>
                      }
                    />
                    <Route
                      path={PLAY_SUB_ROUTES_PATHS.planning}
                      element={
                        <PermissionProtected>
                          <PlanningTab />
                        </PermissionProtected>
                      }
                    />
                    <Route
                      path={PLAY_SUB_ROUTES_PATHS.settings}
                      element={
                        <PermissionProtected>
                          <PlaySettingsTab />
                        </PermissionProtected>
                      }
                    />
                    <Route index element={<NavigateToDefaultSubpath />} />
                    <Route path="*" element={<PageNotFound />} />
                  </Routes>
                </ScriptContextProvider>
              </PlayPageLayout>
            </ScriptUndoRedoContextProvider>
          </BlockingTabToolbarContextProvider>
        </ScriptTabToolbarContextProvider>
      </PlayContextProvider>
    </ErrorBoundary>
  );
}

export default PlayPage;
