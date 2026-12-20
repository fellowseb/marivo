import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import classNames from "classnames";
import Icon from "../../components/icon.component";
import styles from "./blocking-stage-controls.module.css";

export interface BlockingStageControlsProps {
  snapEnabled: boolean;
  onToggleSnap: () => void;
  /** show the snap-grid overlay on the 2D view */
  showGrid: boolean;
  onToggleShowGrid: () => void;
  /** simplified B&W render mode (#330 phase 3) */
  simplifiedView: boolean;
  onToggleSimplifiedView: () => void;
  /** opens the floorplan library; menu item hidden when not provided (read-only) */
  onChangeFloorplan?: () => void;
  /** opens the topology floorplan editor (#330); hidden when not provided */
  onEditFloorplan?: () => void;
  /** isometric 3D view (#330 phase 4): dedicated toggle button above the cog
   * (icon + label show the view you switch TO); hidden when not provided
   */
  view3d?: boolean;
  onToggleView3d?: () => void;
  /** rotate the 3D camera to the other side; button shown in 3D mode only */
  onFlipView?: () => void;
  /** current camera yaw (0 = front-right, 90 = front-left): picks the button label */
  viewOrientation?: number;
}

/**
 * Icon-only cog at the bottom-left of the 2D stage view. Clicking it expands a
 * menu upwards (and to the right) with the stage options: snap to grid,
 * change floorplan (#312), edit floorplan with the topology-based editor
 * of #330.
 */
export function BlockingStageControls(props: BlockingStageControlsProps) {
  const { t } = useTranslation("blocking");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // close on outside click / Escape while the menu is open
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.root} ref={rootRef}>
      {open ? (
        <div className={styles.menu} role="menu" aria-label={t("controls.stageMenu")}>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={props.showGrid}
            className={styles.menuItem}
            onClick={() => props.onToggleShowGrid()}
          >
            <span className={styles.check}>
              {props.showGrid ? <Icon value="accept" size="small" mode="primary" /> : null}
            </span>
            {t("controls.showGrid")}
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={props.snapEnabled}
            className={styles.menuItem}
            onClick={() => props.onToggleSnap()}
          >
            <span className={styles.check}>
              {props.snapEnabled ? <Icon value="accept" size="small" mode="primary" /> : null}
            </span>
            {t("panels.snapToGrid")}
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={props.simplifiedView}
            className={styles.menuItem}
            onClick={() => props.onToggleSimplifiedView()}
          >
            <span className={styles.check}>
              {props.simplifiedView ? <Icon value="accept" size="small" mode="primary" /> : null}
            </span>
            {t("controls.simplifiedView")}
          </button>
          {props.onChangeFloorplan ? (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => {
                setOpen(false);
                props.onChangeFloorplan?.();
              }}
            >
              {t("controls.changeFloorplan")}
            </button>
          ) : null}
          {props.onEditFloorplan ? (
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={() => {
                setOpen(false);
                props.onEditFloorplan?.();
              }}
            >
              {t("controls.editFloorplan")}
            </button>
          ) : null}
        </div>
      ) : null}
      {props.view3d && props.onFlipView ? (
        <button
          type="button"
          className={styles.cog}
          aria-label={
            props.viewOrientation === 90 ? t("controls.viewRightSide") : t("controls.viewLeftSide")
          }
          title={
            props.viewOrientation === 90 ? t("controls.viewRightSide") : t("controls.viewLeftSide")
          }
          onClick={() => props.onFlipView?.()}
        >
          <Icon value="flipView" size="medium" mode="primary" />
        </button>
      ) : null}
      {props.onToggleView3d ? (
        <button
          type="button"
          className={styles.cog}
          aria-label={props.view3d ? t("controls.view2d") : t("controls.view3d")}
          title={props.view3d ? t("controls.view2d") : t("controls.view3d")}
          onClick={() => props.onToggleView3d?.()}
        >
          <Icon value={props.view3d ? "view2d" : "view3d"} size="medium" mode="primary" />
        </button>
      ) : null}
      <button
        type="button"
        className={classNames({ [styles.cog]: true, [styles.cogOpen]: open })}
        aria-label={t("controls.stageMenu")}
        title={t("controls.stageMenu")}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon value="settings" size="medium" mode="primary" />
      </button>
    </div>
  );
}

export default BlockingStageControls;
