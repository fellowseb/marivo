import { cloneElement, isValidElement, type ReactElement } from "react";
import classNames from "classnames";
import FloatingPanel from "./floating-panel.component";
import { defaultFloatPosition, type SidePanelsContextValue } from "./side-panels.context";

export interface SidePanelSlot {
  id: string;
  /** the panel element; it must forward `collapsed`/`onToggleCollapsed`/`headerRef` to its Panel */
  el: ReactElement;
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
  const {
    dockMode,
    isPanelVisible,
    isPanelCollapsed,
    togglePanelCollapsed,
    getPanelPosition,
    setPanelPosition,
  } = props.panels;

  const visiblePanels = props.slots.filter((p) => isPanelVisible(p.id));

  // issue 325: phones — accordion bottom sheet. Every slot header is rendered
  // (the headers are the panel chooser — the toolbar that toggles panel
  // visibility is hidden on phones), but at most ONE panel body is expanded
  // at a time; the active panel id is persisted to localStorage by the
  // panels context. Tapping an expanded header collapses it (activePanel null).
  if (props.sheetMode) {
    const { activePanel, setActivePanel } = props.panels;
    return (
      <div className={props.sheetClassName}>
        {props.slots.map((p) =>
          isValidElement(p.el)
            ? cloneElement(p.el, {
                key: p.id,
                collapsed: p.id !== activePanel,
                onToggleCollapsed: () => setActivePanel(p.id === activePanel ? null : p.id),
              } as Partial<unknown>)
            : p.el,
        )}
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
