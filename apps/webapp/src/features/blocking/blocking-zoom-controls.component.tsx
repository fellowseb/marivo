import { useTranslation } from "react-i18next";
import Icon from "../../components/icon.component";
import styles from "./blocking-zoom-controls.module.css";

export interface BlockingZoomControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** restore the fit view (show the whole plan) */
  onReframe: () => void;
}

/**
 * Zoom in / zoom out / reframe buttons overlaid at the bottom right of the
 * 2D and 3D stage views (#360). Same visual language as the stage cog
 * buttons (bottom left).
 */
export function BlockingZoomControls(props: BlockingZoomControlsProps) {
  const { t } = useTranslation("blocking");
  return (
    <div className={styles.root}>
      <button
        type="button"
        className={styles.button}
        aria-label={t("controls.zoomIn")}
        title={t("controls.zoomIn")}
        onClick={props.onZoomIn}
      >
        <Icon value="zoomIn" size="medium" mode="primary" />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label={t("controls.zoomOut")}
        title={t("controls.zoomOut")}
        onClick={props.onZoomOut}
      >
        <Icon value="zoomOut" size="medium" mode="primary" />
      </button>
      <button
        type="button"
        className={styles.button}
        aria-label={t("controls.reframe")}
        title={t("controls.reframe")}
        onClick={props.onReframe}
      >
        <Icon value="reframe" size="medium" mode="primary" />
      </button>
    </div>
  );
}

export default BlockingZoomControls;
