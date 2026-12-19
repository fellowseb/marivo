import { useEffect, useRef, useState, type FocusEventHandler } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation } from "react-router";
import Icon from "../components/icon.component";
import type { MenuBarDefinition } from "../components/menubar.component";
import { usePlayContext } from "../features/play-admin/play.context";
import styles from "./mobile-tab-bar.module.css";

/**
 * issue 325: phone-only play-page menu row. Shows only the current tab's
 * name; the three-dots button opens a menu listing the other subpages.
 */
function MobileTabBar(props: { definition: MenuBarDefinition }) {
  const { t } = useTranslation("layout");
  const playContext = usePlayContext();
  const permissions = playContext?.isOk() ? playContext.dataOrThrow().permissions : undefined;
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const items = props.definition.items.filter(
    (item) => !item.accessPermission || permissions?.[item.accessPermission],
  );
  const active = items.find((item) => location.pathname.startsWith(item.path)) ?? items[0];

  // close the dropdown on navigation
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const handleBlur: FocusEventHandler = (event) => {
    if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
    }
  };

  return (
    <div className={styles.bar} ref={containerRef} onBlur={handleBlur}>
      {/* the whole row is the trigger, not only the three dots — issue 325 */}
      <button
        type="button"
        className={styles.barButton}
        aria-label={t("switchTab")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {/* issue 325: the active tab's icon next to its name, like the menu items */}
        {active ? (
          <Icon
            value={active.icon}
            size="small"
            mode="primary"
            customClassNames={[styles.tabIcon]}
          />
        ) : null}
        <span className={styles.currentTab}>{active?.label ?? ""}</span>
        <Icon
          value="dotsVertical"
          size="medium"
          mode="primary"
          customClassNames={[styles.tabIcon]}
        />
      </button>
      {open ? (
        <div className={styles.menu} role="menu">
          {items.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              role="menuitem"
              className={({ isActive }) =>
                isActive ? `${styles.menuItem} ${styles.menuItemActive}` : styles.menuItem
              }
            >
              <Icon value={item.icon} size="small" mode="primary" />
              {item.label}
            </NavLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default MobileTabBar;
