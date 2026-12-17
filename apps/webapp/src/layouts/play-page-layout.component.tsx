import { Suspense, type PropsWithChildren } from "react";
import { Route, Routes } from "react-router";
import { useTranslation } from "react-i18next";
import { usePlayContext } from "../features/play-admin/play.context";
import { MainLayoutBase } from "./main-layout";
import MobileTabBar from "./mobile-tab-bar.component";
import { MOBILE_QUERY, useMediaQuery } from "../lib/use-media-query";
import { makePlayMenuDefinition } from "../features/play-admin/play-page-menubar";
import { MenuBar } from "../components/menubar.component";
import Toolbar from "../components/toolbar.component";
import { PlayPageBreadcrumbs } from "../features/play-admin/play-page.component";
import { ScriptToolbar } from "../features/script-edition/script-tab-toolbar";
import { BlockingToolbar } from "../features/blocking/blocking-tab-toolbar";
import { MEMORIZE_TOOLBAR } from "../features/lines-memorization/memorize-tab-toolbar";
import { StagingNotesToolbar } from "../features/staging-notes/staging-notes-toolbar";
import { NotesToolbarProvider } from "../features/staging-notes/staging-notes-toolbar.context";
import DotsLoader from "../components/dots-loader.component";
import PageNotFound from "../components/page-not-found.component";
import StatusBar from "../components/status-bar.component";
import { StatusBarProvider } from "../components/status-bar.context";

/** centered loader for the main area while play/script data is loading */
function CenteredLoader() {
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

function PlayPageLayout(props: PropsWithChildren) {
  const playContext = usePlayContext();
  const { t } = useTranslation("layout");
  // issue 325: on phones the menu row shows only the current tab + a
  // three-dots switcher, and the toolbar is not displayed
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const playUri = playContext?.dataOr(undefined)?.details.uri ?? "";
  const menuDefinition = makePlayMenuDefinition(t, playUri);
  return (
    <StatusBarProvider>
      {/* wraps both the Toolbar slot and the page content so the staging-notes
        toolbar can drive the current page editor's undo/redo */}
      <NotesToolbarProvider>
        <MainLayoutBase
          StatusBar={<StatusBar />}
          breadcrumbs={
            <Routes>
              <Route path={`*`} element={<PlayPageBreadcrumbs />} />
            </Routes>
          }
          Menu={
            playContext?.isOk() ? (
              <Routes>
                <Route
                  path={`*`}
                  element={
                    isMobile ? (
                      <MobileTabBar definition={menuDefinition} />
                    ) : (
                      <MenuBar definition={menuDefinition} />
                    )
                  }
                />
              </Routes>
            ) : null
          }
          Toolbar={
            !isMobile && playContext?.isOk() ? (
              <Routes>
                <Route path={`script`} element={<ScriptToolbar />} />
                <Route path={`blocking`} element={<BlockingToolbar />} />
                <Route path={`memorize`} element={<Toolbar definition={MEMORIZE_TOOLBAR} />} />
                <Route path={`staging-notes/*`} element={<StagingNotesToolbar />} />
              </Routes>
            ) : null
          }
        >
          {/* the header stays mounted: only the main area is replaced while
          play details or the script are loading */}
          {playContext?.match({
            success() {
              return <Suspense fallback={<CenteredLoader />}>{props.children}</Suspense>;
            },
            failure() {
              return <PageNotFound />;
            },
          }) ?? <CenteredLoader />}
        </MainLayoutBase>
      </NotesToolbarProvider>
    </StatusBarProvider>
  );
}

export default PlayPageLayout;
