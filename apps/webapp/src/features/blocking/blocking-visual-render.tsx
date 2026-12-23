import type { ReactNode } from "react";
import { Circle, Group as KonvaGroup, Line, Rect } from "react-konva";
import type { CharacterAccessory } from "./blocking-visuals.lib";
import { STAGE_COLORS } from "./blocking.config";
import { emitModel, SEAT_MODEL, type ModelEmission } from "./blocking-models.lib";
import { projectEmissionTopDown, SCENE_COLORS, type TopDownShape } from "./blocking-3d.lib";
import { ARMCHAIR_SIZE_MM } from "./stage-state.lib";
import type { PlanObject } from "./stage-plan.models";

/**
 * Simplified black & white render mode (#330 phase 3): pure line art —
 * white fills, black strokes, props as boxes with a cross, characters as
 * circles, seats as plain boxes. Selection/hover/speaking feedback keeps
 * working: when the canvas passes a highlight stroke, it wins over the
 * default black outline.
 */
const SIMPLIFIED_STROKE = "#000000";
const SIMPLIFIED_FILL = "#ffffff";
const SIMPLIFIED_STROKE_WIDTH = 20; // mm
const SIMPLIFIED_CROSS_WIDTH = 15; // mm

/** highlight stroke from the canvas wins; otherwise the B&W default */
const simplifiedStroke = (stroke: string, strokeWidth: number) =>
  strokeWidth > 0 ? stroke : SIMPLIFIED_STROKE;
const simplifiedStrokeWidth = (strokeWidth: number) =>
  Math.max(strokeWidth, SIMPLIFIED_STROKE_WIDTH);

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
  /** simplified B&W mode (#330 phase 3): single circle instead of the catalog marker */
  simplified?: boolean;
}

/** Top-view character marker: pill shoulders + head + orientation arrow, plus an optional costume accessory. */
export function CharacterMarkerNodes(props: CharacterMarkerNodeProps): ReactNode {
  const { r, color, accessory, stroke, strokeWidth } = props;
  if (props.simplified) {
    return (
      <>
        {/* same invisible bbox rect as the catalog marker: rotation pivot */}
        <Rect x={-r} y={-r} width={2 * r} height={2 * r} fill="transparent" listening={false} />
        <Circle
          x={0}
          y={0}
          radius={r}
          fill={SIMPLIFIED_FILL}
          stroke={simplifiedStroke(stroke, strokeWidth)}
          strokeWidth={simplifiedStrokeWidth(strokeWidth)}
        />
      </>
    );
  }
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
  /** simplified B&W mode (#330 phase 3): box with a cross, ignoring the catalog visual */
  simplified?: boolean;
}

/** Prop glyph for a library visual id (#238, catalog #247). */
export function PropShapeNodes(props: PropShapeNodeProps): ReactNode {
  const { w, h, color, visualId, stroke, strokeWidth, params } = props;
  if (props.simplified) {
    return (
      <>
        <Rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          fill={SIMPLIFIED_FILL}
          stroke={simplifiedStroke(stroke, strokeWidth)}
          strokeWidth={simplifiedStrokeWidth(strokeWidth)}
        />
        {/* cross: two diagonals corner to corner; the box is the hit area */}
        <Line
          points={[-w / 2, -h / 2, w / 2, h / 2]}
          stroke={SIMPLIFIED_STROKE}
          strokeWidth={SIMPLIFIED_CROSS_WIDTH}
          listening={false}
        />
        <Line
          points={[-w / 2, h / 2, w / 2, -h / 2]}
          stroke={SIMPLIFIED_STROKE}
          strokeWidth={SIMPLIFIED_CROSS_WIDTH}
          listening={false}
        />
      </>
    );
  }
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

/**
 * Seat object glyph (#330): a seat with a catalog `visualId` renders through
 * the same prop renderer as stage props (centered on the object, like props);
 * without one it falls back to the armchair glyph (backrest on the downstage
 * side, since the audience faces upstage). Position is the object's top-left
 * corner; rotation is around the center, like props.
 */
export function SeatShapeNodes(props: { obj: PlanObject; simplified?: boolean }): ReactNode {
  const { obj } = props;
  if (props.simplified) {
    return (
      <KonvaGroup x={obj.xMm} y={obj.yMm} rotation={obj.rotationDeg ?? 0} listening={false}>
        <Rect
          x={0}
          y={0}
          width={obj.widthMm}
          height={obj.heightMm}
          fill={SIMPLIFIED_FILL}
          stroke={SIMPLIFIED_STROKE}
          strokeWidth={SIMPLIFIED_STROKE_WIDTH}
        />
      </KonvaGroup>
    );
  }
  if (obj.visualId) {
    return (
      <KonvaGroup
        x={obj.xMm + obj.widthMm / 2}
        y={obj.yMm + obj.heightMm / 2}
        rotation={obj.rotationDeg ?? 0}
        listening={false}
      >
        <PropShapeNodes
          w={obj.widthMm}
          h={obj.heightMm}
          color={obj.color ?? STAGE_COLORS.armchairSeat}
          visualId={obj.visualId}
          stroke={STAGE_COLORS.armchairBack}
          strokeWidth={20}
        />
      </KonvaGroup>
    );
  }
  const w = obj.widthMm;
  const h = obj.heightMm;
  return (
    <KonvaGroup x={obj.xMm} y={obj.yMm} rotation={obj.rotationDeg ?? 0} listening={false}>
      {/* seat cushion */}
      <Rect
        x={w * 0.14}
        y={h * 0.18}
        width={w * 0.72}
        height={h * 0.55}
        fill={STAGE_COLORS.armchairSeat}
        cornerRadius={50}
      />
      {/* armrests */}
      <Rect
        x={0}
        y={h * 0.18}
        width={w * 0.14}
        height={h * 0.62}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={30}
      />
      <Rect
        x={w * 0.86}
        y={h * 0.18}
        width={w * 0.14}
        height={h * 0.62}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={30}
      />
      {/* backrest on the downstage side (bottom) */}
      <Rect
        x={w * 0.05}
        y={h * 0.72}
        width={w * 0.9}
        height={h * 0.28}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={40}
        stroke={STAGE_COLORS.wallStroke}
        strokeWidth={20}
      />
    </KonvaGroup>
  );
}

/**
 * Top-down projection of a model emission (#339): renders the same shapes
 * the 3D view projects isometrically, seen from directly above. An optional
 * highlight stroke draws a bounding-box outline (selection/hover/speaking
 * feedback from the canvas).
 */
export function ProjectedModelNodes(props: {
  shapes: TopDownShape[];
  stroke?: string;
  strokeWidth?: number;
}): ReactNode {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const shape of props.shapes) {
    if (shape.kind === "polygon") {
      for (let i = 0; i < shape.points.length; i += 2) {
        minX = Math.min(minX, shape.points[i]);
        maxX = Math.max(maxX, shape.points[i]);
        minY = Math.min(minY, shape.points[i + 1]);
        maxY = Math.max(maxY, shape.points[i + 1]);
      }
    } else {
      minX = Math.min(minX, shape.x - shape.r);
      maxX = Math.max(maxX, shape.x + shape.r);
      minY = Math.min(minY, shape.y - shape.r);
      maxY = Math.max(maxY, shape.y + shape.r);
    }
  }
  const outline =
    props.stroke && props.stroke !== "transparent" && props.shapes.length > 0 ? (
      <Rect
        x={minX - 60}
        y={minY - 60}
        width={maxX - minX + 120}
        height={maxY - minY + 120}
        stroke={props.stroke}
        strokeWidth={props.strokeWidth ?? 40}
        listening={false}
      />
    ) : null;
  return (
    <KonvaGroup>
      {props.shapes.map((shape, i) =>
        shape.kind === "polygon" ? (
          <Line key={`${shape.id}-${i}`} points={shape.points} closed fill={shape.fill} />
        ) : (
          <Circle
            key={`${shape.id}-${i}`}
            x={shape.x}
            y={shape.y}
            radius={shape.r}
            fill={shape.fill}
          />
        ),
      )}
      {outline}
    </KonvaGroup>
  );
}

/** Emission of the armchair model for a floorplan seat object (#339). */
export function seatEmission(obj: PlanObject): ModelEmission {
  return emitModel(SEAT_MODEL, {
    id: obj.id,
    cx: obj.xMm + obj.widthMm / 2,
    cy: obj.yMm + obj.heightMm / 2,
    widthMm: obj.widthMm,
    heightMm: obj.heightMm,
    rotationDeg: obj.rotationDeg ?? 0,
    refWidthMm: ARMCHAIR_SIZE_MM.width,
    refHeightMm: ARMCHAIR_SIZE_MM.height,
    resolveColor: () => SCENE_COLORS.seat,
  });
}

/** Projected top-down shapes of a floorplan seat (#339). */
export function seatTopDownShapes(obj: PlanObject): TopDownShape[] {
  return projectEmissionTopDown(seatEmission(obj));
}
