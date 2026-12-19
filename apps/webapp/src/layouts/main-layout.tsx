import { useEffect, type PropsWithChildren, type ReactNode } from "react";
import { Outlet } from "react-router";
import Header from "./header.component";
import styles from "./main-layout.module.css";
import { NotificationsPanel } from "../components/notifications-panel.component";
import { useNetworkStatusNotifier } from "../lib/use-network-status-notifier";

interface MainLayoutBaseProps {
  breadcrumbs: ReactNode;
  Menu?: ReactNode;
  Toolbar?: ReactNode;
  /** optional always-visible bar at the very bottom (e.g. play pages' status bar, #290) */
  StatusBar?: ReactNode;
}

export function MainLayoutBase(props: PropsWithChildren<MainLayoutBaseProps>) {
  useNetworkStatusNotifier();
  // issue 325: play pages (StatusBar) never scroll the body — their content
  // scrolls in inner containers — so they reclaim the viewport's reserved
  // scrollbar gutter (see index.css); body-scrolling pages keep it
  useEffect(() => {
    if (!props.StatusBar) return;
    const root = document.documentElement;
    root.classList.add("noBodyScroll");
    return () => root.classList.remove("noBodyScroll");
  }, [props.StatusBar]);
  return (
    <div
      className={
        props.StatusBar ? `${styles.mainContainer} ${styles.withStatusBar}` : styles.mainContainer
      }
    >
      <Header pageBreadcrumbs={props.breadcrumbs} Menu={props.Menu} Toolbar={props.Toolbar} />
      <main
        className={styles.main}
        style={{
          // header is 40px + 40px + 1px border; leave a 10px gap below the toolbar
          marginTop: props.Menu ? "calc(5rem + 1px + 10px)" : "4rem",
        }}
      >
        {props.children}
      </main>
      {props.StatusBar}
      <NotificationsPanel />
    </div>
  );
}

type MainLayoutProps = MainLayoutBaseProps;

function MainLayout(props: MainLayoutProps) {
  return (
    <MainLayoutBase {...props}>
      <Outlet />
    </MainLayoutBase>
  );
}

export default MainLayout;
