import {
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
} from "react";
import type { PanelPosition } from "./blocking-panels-layout.lib";
import styles from "./blocking-floating-panel.module.css";

interface BlockingFloatingPanelProps {
  /** persisted position (px, relative to the workspace overlay) */
  position: PanelPosition;
  /** called on drag end: commits the new position (persisted by the context) */
  onPositionChange: (pos: PanelPosition) => void;
  children: ReactElement;
}

/**
 * A panel floating over the workspace (#253): absolutely positioned inside
 * the overlay, draggable by its title bar (the Panel's header gets a
 * dragHandle class + headerRef when rendered inside here).
 */
function BlockingFloatingPanel(props: BlockingFloatingPanelProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ dx: number; dy: number; pointerId: number } | null>(null);
  const [pos, setPos] = useState<PanelPosition>(props.position);

  // follow external position changes (e.g. layout reset / load)
  useEffect(() => {
    setPos(props.position);
  }, [props.position]);

  const clampToParent = (x: number, y: number): PanelPosition => {
    const el = wrapperRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return { x, y };
    const maxX = Math.max(0, parent.clientWidth - el.offsetWidth);
    const maxY = Math.max(0, parent.clientHeight - el.offsetHeight);
    return {
      x: Math.min(Math.max(0, x), maxX),
      y: Math.min(Math.max(0, y), maxY),
    };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // only the title bar drags the panel; never swallow clicks on interactive
    // elements inside the header (e.g. the close cross)
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    if (!(e.target as HTMLElement).closest('[class*="dragHandle"]')) return;
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      pointerId: e.pointerId,
    };
    headerRef.current?.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const el = wrapperRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent) return;
    const parentRect = parent.getBoundingClientRect();
    setPos(
      clampToParent(e.clientX - parentRect.left - drag.dx, e.clientY - parentRect.top - drag.dy),
    );
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    headerRef.current?.releasePointerCapture(e.pointerId);
    props.onPositionChange(pos);
  };

  return (
    <div
      ref={wrapperRef}
      className={styles.floatingPanel}
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {isValidElement(props.children)
        ? cloneElement(props.children, { headerRef } as Partial<unknown>)
        : props.children}
    </div>
  );
}

export default BlockingFloatingPanel;
