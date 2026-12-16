import { useAuth, useUser } from "@clerk/react";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router";
import styles from "./header.module.css";
import Button from "../components/button.component";
import Icon from "../components/icon.component";
import InstallAppButton from "../features/pwa/install-app-button.component";
import { MOBILE_QUERY, useMediaQuery } from "../lib/use-media-query";

interface HeaderBreadcrumbsProps {
  crumbs: ReactNode[];
}

export function HeaderBreadcrumbs(props: HeaderBreadcrumbsProps) {
  return (
    <>
      {props.crumbs.map((node, idx) => {
        const arrow = <div className={styles.breadcrumbArrow}>▶ </div>;
        return (
          <Fragment key={idx}>
            {arrow}
            {node}
          </Fragment>
        );
      })}
    </>
  );
}

interface HeaderProps {
  pageBreadcrumbs: ReactNode;
  Menu?: ReactNode;
  Toolbar?: ReactNode;
}

function Header(props: HeaderProps) {
  const user = useUser();
  const auth = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation("layout");
  // issue 325: on phones the header compacts to logo + icon-only actions
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const handleSignout = async () => {
    await auth.signOut();
    navigate("/");
  };
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={styles.logoContainer}>
          <NavLink to="/" className={styles.logo} />
        </div>
        {!isMobile && <div className={styles.breadcrumbs}>{props.pageBreadcrumbs}</div>}
        <NavLink className={styles.user} to="/my-account">
          <Icon value="user" mode="primary" size="medium" />
          {!isMobile && (user.user?.username ?? "")}
        </NavLink>
        <div className={styles.userActionsMenu}>
          <InstallAppButton compact={isMobile} />
          <Button icon="help" />
          <Button icon="notification">{isMobile ? undefined : "0"}</Button>
          <Button icon="signout" onClick={handleSignout} title={t("signOut")}>
            {isMobile ? undefined : t("signOut")}
          </Button>
        </div>
      </div>
      {props.Menu ? (
        <div className={styles.mainMenu}>
          {props.Menu}
          {props.Toolbar ? <div className={styles.toolbar}>{props.Toolbar}</div> : null}
        </div>
      ) : null}
    </header>
  );
}

export default Header;
