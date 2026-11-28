import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Circle,
  Group as KonvaGroup,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import { STAGE_COLORS } from "./blocking.config";
import { fitScalePxPerMm } from "./stage-state.lib";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-viewer.module.css";

export interface StageCanvasProps {
  state: StagePlanState;
  /** accessible name for the canvas region */
  label: string;
  /** edit mode: drag & drop, selection, transformer */
  editable: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, xMm: number, yMm: number) => void;
  onTransformEnd: (
    id: string,
    patch: {
      xMm?: number;
      yMm?: number;
      rotationDeg?: number;
      widthMm?: number;
      heightMm?: number;
    },
  ) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
}

/**
 * Konva-based 2D stage renderer (#210, Konva decision on #222): the plan is
 * drawn in a single scaled "world" group so all shape coordinates stay in
 * integer millimeters. Used read-only by the viewer and editable by the
 * editor.
 */
export function BlockingStageCanvas(props: StageCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const [size, setSize] = useState({ width: 800, height: 300 });

  // measure the container; Konva needs explicit pixel sizes
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setSize({
        width: Math.max(50, Math.floor(rect.width)),
        height: Math.max(50, Math.floor(rect.height)),
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { state, editable, selectedId } = props;
  const scale = fitScalePxPerMm(state.plan.dimensionsMm, size.width, size.height);
  const { width: planW, height: planH } = state.plan.dimensionsMm;
  // center the plan in the viewport
  const worldX = (size.width - planW * scale) / 2;
  const worldY = (size.height - planH * scale) / 2;

  // attach the transformer to the selected node
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selectedId ? stageRef.current?.findOne(`#${CSS.escape(selectedId)}`) : null;
    transformer.nodes(node ? [node as Konva.Shape] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedId, state.elements]);

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.target === e.target.getStage()) props.onSelect(null);
  };

  const renderBackground = () =>
    state.plan.background.elements.map((el) => {
      const g = el.geometry;
      const fill =
        el.style?.role === "armchair" ? STAGE_COLORS.armchairFill : STAGE_COLORS.backgroundFill;
      if (g.kind === "rect") {
        return (
          <Rect
            key={el.id}
            x={g.xMm}
            y={g.yMm}
            width={g.widthMm}
            height={g.heightMm}
            stroke={STAGE_COLORS.backgroundStroke}
            fill={fill}
            listening={false}
          />
        );
      }
      if (g.kind === "path") {
        return (
          <Line
            key={el.id}
            points={g.points.flatMap((p) => [p.xMm, p.yMm])}
            closed
            stroke={STAGE_COLORS.backgroundStroke}
            fill={fill}
            listening={false}
          />
        );
      }
      // image background: placeholder outline until image loading lands
      return (
        <Rect
          key={el.id}
          x={g.xMm}
          y={g.yMm}
          width={g.widthMm}
          height={g.heightMm}
          stroke={STAGE_COLORS.backgroundStroke}
          dash={[8, 4]}
          listening={false}
        />
      );
    });

  const renderElement = (el: StagePlanState["elements"][number]) => {
    const isSelected = el.id === selectedId;
    const common = {
      id: el.id,
      x: el.xMm,
      y: el.yMm,
      rotation: el.rotationDeg ?? 0,
      draggable: editable && !el.locked,
      onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        e.cancelBubble = true;
        props.onSelect(el.id);
      },
      onTap: (e: Konva.KonvaEventObject<TouchEvent>) => {
        e.cancelBubble = true;
        props.onSelect(el.id);
      },
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
        props.onMove(el.id, Math.round(e.target.x()), Math.round(e.target.y()));
      },
      onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
        const node = e.target as Konva.Shape;
        const patch: {
          xMm?: number;
          yMm?: number;
          rotationDeg?: number;
          widthMm?: number;
          heightMm?: number;
        } = {
          xMm: Math.round(node.x()),
          yMm: Math.round(node.y()),
          rotationDeg: Math.round(node.rotation()),
        };
        if (el.widthMm !== undefined)
          patch.widthMm = Math.max(1, Math.round(el.widthMm * node.scaleX()));
        if (el.heightMm !== undefined)
          patch.heightMm = Math.max(1, Math.round(el.heightMm * node.scaleY()));
        node.scaleX(1);
        node.scaleY(1);
        props.onTransformEnd(el.id, patch);
      },
    };
    if (el.kind === "character") {
      const r = (el.widthMm ?? 800) / 2;
      return (
        <KonvaGroup key={el.id} {...common}>
          <Circle
            radius={r}
            fill={STAGE_COLORS.character}
            stroke={isSelected ? STAGE_COLORS.selected : "transparent"}
            strokeWidth={isSelected ? 60 : 0}
          />
          <Text
            text={el.label}
            fontSize={280}
            fill={STAGE_COLORS.label}
            y={r + 60}
            width={r * 4}
            align="center"
            listening={false}
          />
        </KonvaGroup>
      );
    }
    return (
      <KonvaGroup key={el.id} {...common}>
        <Rect
          width={el.widthMm ?? 800}
          height={el.heightMm ?? 600}
          fill={el.color ?? STAGE_COLORS.prop}
          stroke={isSelected ? STAGE_COLORS.selected : "transparent"}
          strokeWidth={isSelected ? 60 : 0}
          cornerRadius={80}
        />
        <Text
          text={el.label}
          fontSize={260}
          fill="#ffffff"
          width={el.widthMm ?? 800}
          height={el.heightMm ?? 600}
          align="center"
          verticalAlign="middle"
          listening={false}
        />
      </KonvaGroup>
    );
  };

  const propsLayer = state.elements.filter((el) => el.layer === "props");
  const charactersLayer = state.elements.filter((el) => el.layer === "characters");

  return (
    <div
      ref={wrapRef}
      className={styles.canvas}
      role="application"
      aria-label={props.label}
      tabIndex={editable ? 0 : -1}
      onKeyDown={props.onKeyDown}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        onMouseDown={handleStageMouseDown}
        onTouchStart={handleStageMouseDown}
      >
        <Layer>
          <KonvaGroup x={worldX} y={worldY} scaleX={scale} scaleY={scale}>
            {/* stage floor */}
            <Rect
              x={0}
              y={0}
              width={planW}
              height={planH}
              fill={STAGE_COLORS.floorFill}
              stroke={STAGE_COLORS.floorStroke}
              strokeWidth={40}
              listening={false}
            />
            {renderBackground()}
            {propsLayer.map(renderElement)}
            {charactersLayer.map(renderElement)}
          </KonvaGroup>
          {editable ? <Transformer ref={transformerRef} rotateEnabled /> : null}
        </Layer>
      </Stage>
    </div>
  );
}

export default BlockingStageCanvas;
