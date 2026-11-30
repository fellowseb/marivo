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
          origin so rotation pivots exactly at the marker center. NOT a hit
          area — the visible glyph shapes below are the hit areas, so the
          marker is not clickable far beyond its pixels */}
      <Rect x={-r} y={-r} width={2 * r} height={2 * r} fill="transparent" listening={false} />
      {/* costume accessories are drawn behind the body */}
      {accessory === "scarf" ? (
        <Rect
          x={-r * 0.35}
          y={-r * 0.62}
          width={r * 0.7}
          height={r * 0.3}
          cornerRadius={r * 0.12}
          fill={color}
        />
      ) : null}
      {accessory === "wig" ? <Circle x={0} y={-r * 0.08} radius={r * 0.58} fill={color} /> : null}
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
          fill={accessory === "weddingDress" ? "#ffffff" : color}
          stroke={accessory === "weddingDress" ? STAGE_COLORS.label : undefined}
          strokeWidth={accessory === "weddingDress" ? 20 : 0}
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
      />
      {accessory === "hat" ? (
        <Line
          points={[-r * 0.4, -r * 0.32, r * 0.4, -r * 0.32, 0, -r * 0.72]}
          closed
          fill={color}
        />
      ) : null}
      {/* NOTE: the orientation arrow is NOT part of the visual — the canvas
          adds it to the scene graph a posteriori (see blocking-stage-canvas) */}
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
  /** data-driven catalog parameters of the active configuration (#247) */
  params?: Record<string, string | number>;
}

/** Prop glyph for a library visual id (#238, catalog #247). */
export function PropShapeNodes(props: PropShapeNodeProps): ReactNode {
  const { w, h, color, visualId, stroke, strokeWidth, params } = props;
  const paramColor = (key: string, fallback: string) => {
    const v = params?.[key];
    return typeof v === "string" && v ? v : fallback;
  };
  const m = Math.min(w, h);
  switch (visualId) {
    case "prop-circle":
      return (
        <Circle
          x={0}
          y={0}
          radius={Math.min(w, h) / 2}
          fill={color}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    case "prop-rug":
      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={color}
            stroke={paramColor("border", STAGE_COLORS.label)}
            strokeWidth={Math.max(30, Math.min(w, h) * 0.04)}
            cornerRadius={Math.min(w, h) * 0.08}
          />
          {/* inner border drawn as a closed stroke-only Line (a transparent
              Rect would not count as a hit area) */}
          <Line
            points={[
              -w / 2 + m * 0.12,
              -h / 2 + m * 0.12,
              w / 2 - m * 0.12,
              -h / 2 + m * 0.12,
              w / 2 - m * 0.12,
              h / 2 - m * 0.12,
              -w / 2 + m * 0.12,
              h / 2 - m * 0.12,
            ]}
            closed
            stroke={paramColor("border", STAGE_COLORS.label)}
            strokeWidth={Math.max(15, m * 0.02)}
          />
        </>
      );
    case "prop-floor-lamp":
      return (
        <>
          {/* base */}
          <Circle x={0} y={h * 0.38} radius={w * 0.22} fill={color} />
          {/* pole */}
          <Line
            points={[0, h * 0.38, 0, -h * 0.28]}
            stroke={color}
            strokeWidth={Math.max(20, w * 0.05)}
          />
          {/* shade (trapezoid) */}
          <Line
            points={[
              -w * 0.3,
              -h * 0.28,
              w * 0.3,
              -h * 0.28,
              w * 0.2,
              -h * 0.48,
              -w * 0.2,
              -h * 0.48,
            ]}
            closed
            fill={paramColor("shade", "#fef3c7")}
            stroke={color}
            strokeWidth={Math.max(10, w * 0.02)}
          />
        </>
      );
    case "prop-plant":
      return (
        <>
          {/* foliage */}
          <Circle x={0} y={-h * 0.12} radius={Math.min(w, h) * 0.3} fill={color} />
          <Circle x={-w * 0.18} y={h * 0.02} radius={Math.min(w, h) * 0.2} fill={color} />
          <Circle x={w * 0.18} y={h * 0.02} radius={Math.min(w, h) * 0.2} fill={color} />
          {/* pot */}
          <Line
            points={[
              -w * 0.22,
              h * 0.18,
              w * 0.22,
              h * 0.18,
              w * 0.16,
              h * 0.42,
              -w * 0.16,
              h * 0.42,
            ]}
            closed
            fill={paramColor("pot", "#9a3412")}
          />
        </>
      );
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
            // backrest listens too: it sticks out above the seat and must
            // be clickable for selection/hover
            <Rect
              x={-w / 2}
              y={-h / 2 - h * 0.18}
              width={w}
              height={h * 0.18}
              fill={color}
              stroke={stroke}
              strokeWidth={strokeWidth}
              cornerRadius={40}
            />
          ) : null}
        </>
      );
    case "prop-candelabra":
      return (
        <>
          <Line points={[0, h * 0.4, 0, -h * 0.1]} stroke={color} strokeWidth={60} />
          <Circle x={0} y={-h * 0.2} radius={w * 0.18} fill={color} />
          <Circle x={-w * 0.25} y={-h * 0.05} radius={w * 0.1} fill="#fbbf24" />
          <Circle x={w * 0.25} y={-h * 0.05} radius={w * 0.1} fill="#fbbf24" />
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
