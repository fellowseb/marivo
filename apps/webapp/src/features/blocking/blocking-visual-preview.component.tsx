import { Group as KonvaGroup, Layer, Stage } from "react-konva";
import { findVisual } from "./blocking-visuals.lib";
import { CharacterMarkerNodes, PropShapeNodes } from "./blocking-visual-render";

interface VisualPreviewProps {
  kind: "character" | "prop";
  visualId: string;
  color: string;
  widthMm: number;
  heightMm: number;
  sizePx: number;
  /** data-driven catalog parameters (#247): secondary colors etc. */
  params?: Record<string, string | number>;
}

/**
 * Miniature 2D rendering of a library visual (#238), used in the
 * configuration dialog (embedded canvas editor) and the Details pane.
 * Reuses the same Konva renderers as the stage canvas, scaled to fit.
 */
export function VisualPreview(props: VisualPreviewProps) {
  const { kind, visualId, color, widthMm, heightMm, sizePx, params } = props;
  const margin = Math.max(4, Math.round(sizePx * 0.08));
  const scale = (sizePx - 2 * margin) / Math.max(widthMm, heightMm);
  return (
    <Stage
      width={sizePx}
      height={sizePx}
      style={{ border: "1px solid var(--color-border-strong)", borderRadius: 6 }}
    >
      <Layer>
        <KonvaGroup x={sizePx / 2} y={sizePx / 2} scaleX={scale} scaleY={scale}>
          {kind === "character" ? (
            <CharacterMarkerNodes
              r={widthMm / 2}
              color={color}
              accessory={findVisual(visualId)?.accessory}
              stroke="transparent"
              strokeWidth={0}
            />
          ) : (
            <PropShapeNodes
              w={widthMm}
              h={heightMm}
              color={color}
              visualId={visualId}
              stroke="transparent"
              strokeWidth={0}
              params={params}
            />
          )}
        </KonvaGroup>
      </Layer>
    </Stage>
  );
}

export default VisualPreview;
