import { useTranslation } from "react-i18next";
import BlockingStageCanvas from "./blocking-stage-canvas.component";
import type { StagePlanState } from "./stage-plan.models";
import { DEFAULT_STAGE_GRID_MM } from "./stage-state.lib";
import styles from "./blocking-stage-viewer.module.css";

interface BlockingStageViewerProps {
  state: StagePlanState;
  /** show the snap-grid overlay on the plan (#312) */
  showGrid?: boolean;
  /** simplified B&W render mode (#330 phase 3) */
  simplifiedView?: boolean;
}

/**
 * Read-only Konva stage view (#210): same renderer as the editor, without
 * drag & drop / selection (used when the user lacks `blockingWrite`).
 */
export function BlockingStageViewer(props: BlockingStageViewerProps) {
  const { t } = useTranslation("blocking");
  return (
    <div className={styles.container}>
      <div className={styles.title}>{t("stage.title")}</div>
      <BlockingStageCanvas
        state={props.state}
        label={t("stage.label")}
        editable={false}
        snapEnabled={false}
        gridMm={DEFAULT_STAGE_GRID_MM}
        showGrid={props.showGrid}
        simplified={props.simplifiedView}
        selectedId={null}
        onSelect={() => undefined}
        onMove={() => undefined}
        onTransformEnd={() => undefined}
      />
    </div>
  );
}

export default BlockingStageViewer;
