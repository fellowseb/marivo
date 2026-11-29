import { Group as KonvaGroup, Layer, Stage } from "react-konva";
import { STAGE_COLORS } from "./blocking.config";
import { findVisual } from "./blocking-visuals.lib";
import { CharacterMarkerNodes, PropShapeNodes } from "./blocking-visual-render";
import { activeConfiguration } from "./stage-state.lib";
import type { StageElement } from "./stage-plan.models";

const PREVIEW_SIZE_PX = 72;
const PREVIEW_MARGIN_PX = 6;

interface ConfigurationPreviewProps {
  el: StageElement;
}

/**
 * Small 2D preview of the element's active configuration (#238), shown in
 * the Details pane of the stage directions panel. Reuses the same Konva
 * renderers as the stage canvas, scaled to fit.
 */
export function ConfigurationPreview(props: ConfigurationPreviewProps) {
  const { el } = props;
  const cfg = activeConfiguration(el);
  const w = cfg?.widthMm ?? el.widthMm ?? 800;
  const h = cfg?.heightMm ?? el.heightMm ?? 600;
  const scale = (PREVIEW_SIZE_PX - 2 * PREVIEW_MARGIN_PX) / Math.max(w, h);
  const color =
    cfg?.color ??
    (el.kind === "character" ? STAGE_COLORS.character : (el.color ?? STAGE_COLORS.prop));
  return (
    <Stage
      width={PREVIEW_SIZE_PX}
      height={PREVIEW_SIZE_PX}
      style={{ border: "1px solid var(--color-border-strong)", borderRadius: 6 }}
    >
      <Layer>
        <KonvaGroup x={PREVIEW_SIZE_PX / 2} y={PREVIEW_SIZE_PX / 2} scaleX={scale} scaleY={scale}>
          {el.kind === "character" ? (
            <CharacterMarkerNodes
              r={w / 2}
              color={color}
              accessory={findVisual(cfg?.visualId ?? "")?.accessory}
              stroke="transparent"
              strokeWidth={0}
            />
          ) : (
            <PropShapeNodes
              w={w}
              h={h}
              color={color}
              visualId={cfg?.visualId ?? "prop-rect"}
              stroke="transparent"
              strokeWidth={0}
            />
          )}
        </KonvaGroup>
      </Layer>
    </Stage>
  );
}

export default ConfigurationPreview;
