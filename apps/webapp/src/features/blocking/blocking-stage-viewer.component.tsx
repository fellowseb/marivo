import { useTranslation } from "react-i18next";
import BlockingStageCanvas from "./blocking-stage-canvas.component";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-viewer.module.css";

interface BlockingStageViewerProps {
  state: StagePlanState;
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
        gridMm={0}
        selectedId={null}
        onSelect={() => undefined}
        onMove={() => undefined}
        onTransformEnd={() => undefined}
      />
    </div>
  );
}

export default BlockingStageViewer;
