import type { ReactNode } from "react";
import { Circle, Line, Rect } from "react-konva";
import type { CharacterAccessory } from "./blocking-visuals.lib";
import { STAGE_COLORS } from "./blocking.config";

/**
 * Konva node renderers for the 2D visual library (#238). Shared by the stage
 * canvas and the small preview in the Details pane. All shapes are drawn in
 * local coordinates around the element center (origin = center).
 */

export interface CharacterMarkerNodeProps {
  /** half the marker width in mm */
  r: number;
  color: string;
  accessory?: CharacterAccessory;
  stroke: string;
  strokeWidth: number;
}

/** Top-view character marker: pill shoulders + head + orientation arrow, plus an optional costume accessory. */
export function CharacterMarkerNodes(props: CharacterMarkerNodeProps): ReactNode {
  const { r, color, accessory, stroke, strokeWidth } = props;
  return (
    <>
      {/* invisible symmetric rect: keeps the group bbox centered on the
          origin so rotation pivots exactly at the marker center */}
      <Rect x={-r} y={-r} width={2 * r} height={2 * r} fill="transparent" listening={false} />
      {/* costume accessories are drawn behind the body */}
      {accessory === "scarf" ? (
        <Rect
          x={-r * 0.35}
          y={-r * 0.62}
          width={r * 0.7}
          height={r * 0.3}
          cornerRadius={r * 0.12}
          fill="#dc2626"
          listening={false}
        />
      ) : null}
      {accessory === "wig" ? (
        <Circle x={0} y={-r * 0.08} radius={r * 0.58} fill="#eab308" listening={false} />
      ) : null}
      {accessory === "dress" || accessory === "weddingDress" ? (
        <Line
          points={[
            -r * 0.45,
            r * 0.28,
            r * 0.45,
            r * 0.28,
            accessory === "weddingDress" ? r * 0.95 : r * 0.8,
            r * 0.95,
            accessory === "weddingDress" ? -r * 0.95 : -r * 0.8,
            r * 0.95,
          ]}
          closed
          fill={accessory === "weddingDress" ? "#ffffff" : "#db2777"}
          stroke={accessory === "weddingDress" ? STAGE_COLORS.label : undefined}
          strokeWidth={accessory === "weddingDress" ? 20 : 0}
          listening={false}
        />
      ) : null}
      {/* pill-shaped shoulders, ACROSS the facing direction (long axis in x,
          90° from the arrow which points +y at rotation 0) */}
      <Rect
        x={-r}
        y={-r * 0.35}
        width={2 * r}
        height={r * 0.7}
        cornerRadius={r * 0.35}
        fill={color}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      {/* head, centered on top of the shoulders, a bit wider than the pill is tall */}
      <Circle
        x={0}
        y={0}
        radius={r * 0.45}
        fill="#ffffff"
        stroke={STAGE_COLORS.label}
        strokeWidth={20}
        listening={false}
      />
      {accessory === "hat" ? (
        <Line
          points={[-r * 0.4, -r * 0.32, r * 0.4, -r * 0.32, 0, -r * 0.72]}
          closed
          fill="#1f2937"
          listening={false}
        />
      ) : null}
      {/* orientation marker: a small filled triangle at the front edge,
          pointing downstage (+y) at rotation 0 */}
      <Line
        points={[0, r * 0.98, -r * 0.22, r * 0.72, r * 0.22, r * 0.72]}
        closed
        fill={STAGE_COLORS.label}
        listening={false}
      />
    </>
  );
}

export interface PropShapeNodeProps {
  w: number;
  h: number;
  color: string;
  visualId: string;
  stroke: string;
  strokeWidth: number;
}

/** Prop glyph for a library visual id (#238). */
export function PropShapeNodes(props: PropShapeNodeProps): ReactNode {
  const { w, h, color, visualId, stroke, strokeWidth } = props;
  switch (visualId) {
    case "prop-table":
      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={color}
            stroke={stroke}
            strokeWidth={strokeWidth}
            cornerRadius={60}
          />
          {/* table edge line */}
          <Line
            points={[-w / 2 + 60, 0, w / 2 - 60, 0]}
            stroke={STAGE_COLORS.label}
            strokeWidth={20}
            listening={false}
          />
        </>
      );
    case "prop-table-folded":
    case "prop-chair":
      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={color}
            stroke={stroke}
            strokeWidth={strokeWidth}
            cornerRadius={80}
          />
          {visualId === "prop-chair" ? (
            <Rect
              x={-w / 2}
              y={-h / 2 - h * 0.18}
              width={w}
              height={h * 0.18}
              fill={color}
              stroke={stroke}
              strokeWidth={strokeWidth}
              cornerRadius={40}
              listening={false}
            />
          ) : null}
        </>
      );
    case "prop-candelabra":
      return (
        <>
          {/* invisible hit area: the glyph shapes are non-listening, without
              this the prop could not be hovered/selected in the 2D view */}
          <Rect x={-w / 2} y={-h / 2} width={w} height={h} fill="transparent" />
          <Line
            points={[0, h * 0.4, 0, -h * 0.1]}
            stroke={color}
            strokeWidth={60}
            listening={false}
          />
          <Circle x={0} y={-h * 0.2} radius={w * 0.18} fill={color} listening={false} />
          <Circle x={-w * 0.25} y={-h * 0.05} radius={w * 0.1} fill="#fbbf24" listening={false} />
          <Circle x={w * 0.25} y={-h * 0.05} radius={w * 0.1} fill="#fbbf24" listening={false} />
        </>
      );
    case "prop-rect":
    default:
      return (
        <Rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill={color}
          stroke={stroke}
          strokeWidth={strokeWidth}
          cornerRadius={80}
        />
      );
  }
}
