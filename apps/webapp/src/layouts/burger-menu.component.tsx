import { useAuth } from "@clerk/react";
import { useRef, useState, type FocusEventHandler } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router";
import Button from "../components/button.component";
import Icon from "../components/icon.component";
import { promptInstall, useInstallButtonVisible } from "../features/pwa/pwa.lib";
import styles from "./header.module.css";

/**
 * issue 325: phone-only burger menu (top-left of the header) with the
 * app-level links that no longer fit in the compact mobile header:
 * My plays, New play, My account, Install app (when available), Sign out.
 */
function BurgerMenu() {
  const { t } = useTranslation("layout");
  const auth = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canInstall = useInstallButtonVisible();

  const handleSignout = async () => {
    setOpen(false);
    await auth.signOut();
    navigate("/");
  };

  // close when focus leaves the menu entirely (same pattern as MenuDropdown)
  const handleBlur: FocusEventHandler = (event) => {
    if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
    }
  };

  return (
    <div className={styles.burger} ref={containerRef} onBlur={handleBlur}>
      <button
        type="button"
        className={styles.burgerButton}
        aria-label={t("openMenu")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon value="menu" size="medium" mode="primary" />
      </button>
      {open ? (
        <div className={styles.burgerMenu} role="menu">
          <NavLink to="/plays" role="menuitem" onClick={() => setOpen(false)}>
            {t("myPlays")}
          </NavLink>
          <NavLink to="/plays/new" role="menuitem" onClick={() => setOpen(false)}>
            {t("newPlay")}
          </NavLink>
          <NavLink to="/my-account" role="menuitem" onClick={() => setOpen(false)}>
            {t("myAccount")}
          </NavLink>
          {canInstall ? (
            <Button
              icon="install"
              onClick={() => {
                setOpen(false);
                void promptInstall();
              }}
            >
              {t("installApp")}
            </Button>
          ) : null}
          <Button icon="signout" onClick={handleSignout}>
            {t("signOut")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export default BurgerMenu;
