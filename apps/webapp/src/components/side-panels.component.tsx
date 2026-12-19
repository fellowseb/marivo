import { cloneElement, isValidElement, useRef, useState, type ReactElement } from "react";
import classNames from "classnames";
import { useTranslation } from "react-i18next";
import FloatingPanel from "./floating-panel.component";
import Icon, { type IconValue } from "./icon.component";
import { defaultFloatPosition, type SidePanelsContextValue } from "./side-panels.context";
import styles from "./side-panels.module.css";

export interface SidePanelSlot {
  id: string;
  /** the panel element; it must forward `collapsed`/`onToggleCollapsed`/`headerRef` to its Panel */
  el: ReactElement;
  /** label used by the phone sheet chooser (issue 325); falls back to the id */
  title?: string;
  /** panel icon shown in the phone sheet header and chooser menu (issue 325) */
  icon?: IconValue;
}

interface SidePanelsProps {
  /** the page's own side-panels context value (from its own createSidePanels() hook) */
  panels: SidePanelsContextValue;
  /** the panel slots to render */
  slots: SidePanelSlot[];
  /** class of the dock container when docked (the page positions it: fixed or flex child) */
  dockClassName: string;
  /** extra class on the dock container when docked on the left */
  dockLeftClassName?: string;
  /** class of the overlay container in float mode (absolute/fixed inset-0, pointer-events: none) */
  overlayClassName: string;
  /** issue 325: phones render the visible panels as a bottom sheet instead of
   * dock/float (no side space, float positions are meaningless on a phone) */
  sheetMode?: boolean;
  /** class of the bottom-sheet container in sheet mode (the page styles it) */
  sheetClassName?: string;
}

/**
 * Renders a page's side panels according to its panels layout (#253):
 * docked left/right — all panels stay in the dock, collapsible from their
 * title bar; floating — panels float over the workspace (draggable, closable
 * with the cross), with per-mode persisted visibility and positions.
 */
export function SidePanels(props: SidePanelsProps) {
  const { t } = useTranslation("common");
  const {
    dockMode,
    isPanelVisible,
    isPanelCollapsed,
    togglePanelCollapsed,
    getPanelPosition,
    setPanelPosition,
  } = props.panels;
  // issue 325: phone sheet — the panel chooser menu state (hooks stay
  // unconditional; only used in sheet mode)
  const [sheetMenuOpen, setSheetMenuOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);

  const visiblePanels = props.slots.filter((p) => isPanelVisible(p.id));

  // issue 325: phones — bottom sheet reduced to a single header row. The
  // row IS the chooser: its title button opens a menu listing the panels
  // (no permanent extra bar, no stacked collapsed headers), and the
  // collapse/expand toggle sits at its right. The active panel renders
  // below with its own header hidden (.marivo-sheet rule in
  // panel.module.css) so the sheet header is the only header — it never
  // scrolls away since the body scrolls beneath it. Active panel and
  // collapsed state are persisted to localStorage by the panels context.
  if (props.sheetMode) {
    const { activePanel, setActivePanel } = props.panels;
    const active = props.slots.find((p) => p.id === activePanel) ?? null;
    const collapsed = active ? isPanelCollapsed(active.id) : false;
    return (
      <div
        ref={sheetRef}
        className={classNames(props.sheetClassName, styles.sheetRoot, "marivo-sheet")}
        onBlur={(event) => {
          if (!sheetRef.current?.contains(event.relatedTarget as Node | null)) {
            setSheetMenuOpen(false);
          }
        }}
      >
        <div className={styles.sheetBar}>
          <button
            type="button"
            className={styles.sheetTitleButton}
            aria-haspopup="menu"
            aria-expanded={sheetMenuOpen}
            aria-label={t("choosePanel")}
            onClick={() => setSheetMenuOpen((v) => !v)}
          >
            {active?.icon ? <Icon value={active.icon} size="small" mode="primary" /> : null}
            <span className={styles.sheetTitle}>
              {active ? (active.title ?? active.id) : t("choosePanel")}
            </span>
            <Icon value="triangleDown" size="small" mode="primary" />
          </button>
          {active ? (
            <button
              type="button"
              className={styles.sheetCollapseButton}
              aria-label={collapsed ? t("expandPanel") : t("collapsePanel")}
              title={collapsed ? t("expandPanel") : t("collapsePanel")}
              onClick={() => togglePanelCollapsed(active.id)}
            >
              <Icon
                value="triangleDown"
                size="small"
                mode="primary"
                customClassNames={collapsed ? [styles.chevronCollapsed] : []}
              />
            </button>
          ) : null}
          {sheetMenuOpen ? (
            <div className={styles.sheetMenu} role="menu">
              {props.slots.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitem"
                  className={classNames(styles.sheetMenuItem, {
                    [styles.sheetMenuItemActive]: p.id === activePanel,
                  })}
                  onClick={() => {
                    setActivePanel(p.id === activePanel ? null : p.id);
                    setSheetMenuOpen(false);
                  }}
                >
                  {p.icon ? <Icon value={p.icon} size="small" mode="primary" /> : null}
                  {p.title ?? p.id}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {active && !collapsed && isValidElement(active.el) ? (
          <div className={styles.sheetBody}>{cloneElement(active.el, { key: active.id })}</div>
        ) : null}
      </div>
    );
  }

  if (dockMode === "float") {
    return (
      <div className={props.overlayClassName}>
        {visiblePanels.map((p) => {
          const index = props.slots.indexOf(p);
          return (
            <FloatingPanel
              key={p.id}
              position={getPanelPosition(p.id) ?? defaultFloatPosition(index)}
              onPositionChange={(pos) => setPanelPosition(p.id, pos)}
            >
              {p.el}
            </FloatingPanel>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={classNames(
        props.dockClassName,
        dockMode === "left" ? props.dockLeftClassName : undefined,
      )}
    >
      {visiblePanels.map((p) =>
        isValidElement(p.el)
          ? cloneElement(p.el, {
              key: p.id,
              collapsed: isPanelCollapsed(p.id),
              onToggleCollapsed: () => togglePanelCollapsed(p.id),
            } as Partial<unknown>)
          : p.el,
      )}
    </div>
  );
}
