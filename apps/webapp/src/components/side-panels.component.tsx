import { cloneElement, isValidElement, type ReactElement } from "react";
import classNames from "classnames";
import { useTranslation } from "react-i18next";
import FloatingPanel from "./floating-panel.component";
import { defaultFloatPosition, type SidePanelsContextValue } from "./side-panels.context";
import styles from "./side-panels.module.css";

export interface SidePanelSlot {
  id: string;
  /** the panel element; it must forward `collapsed`/`onToggleCollapsed`/`headerRef` to its Panel */
  el: ReactElement;
  /** label used by the phone sheet chooser (issue 325); falls back to the id */
  title?: string;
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

  const visiblePanels = props.slots.filter((p) => isPanelVisible(p.id));

  // issue 325: phones — bottom sheet with a compact chooser bar (a native
  // select, one row instead of stacked collapsed headers) and at most one
  // panel below it. The active panel keeps its own header, which stays
  // sticky at the top while the body scrolls (.marivo-sheet rule in
  // panel.module.css); collapse/expand goes through the persisted
  // `collapsed` map. Both the active panel and its collapsed state are
  // saved to localStorage by the panels context.
  if (props.sheetMode) {
    const { activePanel, setActivePanel, isPanelCollapsed, togglePanelCollapsed } = props.panels;
    const active = props.slots.find((p) => p.id === activePanel) ?? null;
    return (
      <div className={classNames(props.sheetClassName, styles.sheetRoot, "marivo-sheet")}>
        <div className={styles.sheetBar}>
          <select
            className={styles.sheetSelect}
            aria-label={t("choosePanel")}
            value={activePanel ?? ""}
            onChange={(event) => setActivePanel(event.target.value || null)}
          >
            <option value="">{t("choosePanel")}</option>
            {props.slots.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title ?? p.id}
              </option>
            ))}
          </select>
        </div>
        {active && isValidElement(active.el) ? (
          <div className={styles.sheetBody}>
            {cloneElement(active.el, {
              collapsed: isPanelCollapsed(active.id),
              onToggleCollapsed: () => togglePanelCollapsed(active.id),
            } as Partial<unknown>)}
          </div>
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
