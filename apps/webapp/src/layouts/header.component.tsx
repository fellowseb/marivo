import { useAuth, useUser } from "@clerk/react";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router";
import styles from "./header.module.css";
import Button from "../components/button.component";
import Icon from "../components/icon.component";
import InstallAppButton from "../features/pwa/install-app-button.component";
import BurgerMenu from "./burger-menu.component";
import { usePlayContext } from "../features/play-admin/play.context";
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
  // issue 325: on phones the header compacts to [burger][logo][play title];
  // account/actions live in the burger menu instead
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const playContext = usePlayContext();
  const playTitle = playContext?.dataOr(undefined)?.details.title;
  const handleSignout = async () => {
    await auth.signOut();
    navigate("/");
  };
  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        {isMobile ? <BurgerMenu /> : null}
        <div className={styles.logoContainer}>
          <NavLink to="/" className={styles.logo} />
        </div>
        {isMobile ? (
          <div className={styles.mobilePlayTitle}>{playTitle ?? ""}</div>
        ) : (
          <div className={styles.breadcrumbs}>{props.pageBreadcrumbs}</div>
        )}
        {!isMobile && (
          <NavLink className={styles.user} to="/my-account">
            <Icon value="user" mode="primary" size="medium" />
            {user.user?.username ?? ""}
          </NavLink>
        )}
        {!isMobile && (
          <div className={styles.userActionsMenu}>
            <InstallAppButton />
            <Button icon="help" />
            <Button icon="notification">0</Button>
            <Button icon="signout" onClick={handleSignout}>
              {t("signOut")}
            </Button>
          </div>
        )}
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
