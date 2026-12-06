import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Group as KonvaGroup, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import Konva from "konva";
import DotsLoader from "../../components/dots-loader.component";
import { STAGE_COLORS, STAGE_VIEW_MARGIN_PX } from "./blocking.config";
import { activeConfiguration, fitScalePxPerMm, snapMmToGrid } from "./stage-state.lib";
import { lerpPose } from "./blocking-timeline.lib";
import { findVisual } from "./blocking-visuals.lib";
import { CharacterMarkerNodes, PropShapeNodes } from "./blocking-visual-render";
import type { Pose } from "./blocking.models";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-viewer.module.css";

/**
 * Build a Konva dragBoundFunc that snaps in the parent (mm) coordinate space:
 * Konva passes/returns absolute stage-px positions, so we convert through the
 * parent's absolute transform, snap in mm, and convert back. We snap the
 * TOP-LEFT corner (the model's xMm/yMm = origin minus offset), so the snap on
 * release (moveElement) is idempotent and the element does not jump.
 */
function makeSnapDragBound(gridMm: number) {
  return function (this: Konva.Node, pos: { x: number; y: number }) {
    const parent = this.getParent();
    if (!parent) return pos;
    const abs = parent.getAbsoluteTransform();
    const local = abs.copy().invert().point(pos);
    // the node position IS the element center; snap it in mm space
    const snapped = {
      x: snapMmToGrid(local.x - this.offsetX(), gridMm),
      y: snapMmToGrid(local.y - this.offsetY(), gridMm),
    };
    return abs.point({
      x: snapped.x + this.offsetX(),
      y: snapped.y + this.offsetY(),
    });
  };
}

/**
 * Trajectory of a movement cue (#249): a line from the "from" pose center to
 * the "to" pose center, with a triangle arrowhead whose tip is exactly at the
 * end center, pointing along the movement direction. Non-interactive.
 * NOTE: the model's xMm/yMm IS the marker center (the canvas places the glyph
 * center exactly at xMm/yMm), so no half-size offset here.
 */
function MovementTrajectory(props: { from: Pose; to: Pose }) {
  const { from, to } = props;
  const x1 = from.xMm;
  const y1 = from.yMm;
  const x2 = to.xMm;
  const y2 = to.yMm;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = 220; // mm
  const headW = 140; // mm
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // the line runs center-to-center; the arrowhead TIP is exactly at the end
  // center (x2, y2), with the triangle base behind it along the direction
  const tipX = x2;
  const tipY = y2;
  const baseX = x2 - cos * headLen;
  const baseY = y2 - sin * headLen;
  const leftX = baseX - sin * headW;
  const leftY = baseY + cos * headW;
  const rightX = baseX + sin * headW;
  const rightY = baseY - cos * headW;
  return (
    <>
      <Line
        points={[x1, y1, x2, y2]}
        stroke="#3b82f6"
        strokeWidth={30}
        dash={[80, 40]}
        listening={false}
      />
      <Line
        points={[tipX, tipY, leftX, leftY, rightX, rightY]}
        closed
        fill="#3b82f6"
        listening={false}
      />
    </>
  );
}

export interface StageCanvasProps {
  state: StagePlanState;
  /** accessible name for the canvas region */
  label: string;
  /** live snap-to-grid while dragging (editor only) */
  snapEnabled: boolean;
  gridMm: number;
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
  /** live (uncommitted) position/orientation while dragging/transforming */
  onLiveChange?: (id: string, patch: { xMm?: number; yMm?: number; rotationDeg?: number }) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  /**
   * selected movement cue (#249): all other objects are dimmed (alpha +
   * greyscale), the cue's from/to poses are drawn as ghosts, and the
   * trajectory (line + arrow) from -> to is shown.
   */
  focusMovementCue?: { elementId: string; from: Pose; to: Pose } | null;
  /** movement cues active at the playhead, per element: rendered pose interpolates from->to (#249) */
  activeMovementByElement?: Map<string, { from: Pose; to: Pose; progress: number }>;
  /** drag of a from/to ghost in movement-cue edit mode (#249) */
  onGhostMove?: (which: "from" | "to", pose: Pose) => void;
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
  // null until the first real measurement: the Konva stage is only mounted
  // once the container size is known, so the plan never renders mis-scaled
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // live pose of a from/to ghost while dragging: the trajectory follows in
  // real time (#249); committed on drag end
  const [liveGhost, setLiveGhost] = useState<{ which: "from" | "to"; pose: Pose } | null>(null);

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
  // fit with a margin around the scene, then center the plan in the viewport
  // (view is a placeholder until the first measurement; the Stage only mounts then)
  const view = size ?? { width: 800, height: 300 };
  const scale = fitScalePxPerMm(
    state.plan.dimensionsMm,
    view.width - 2 * STAGE_VIEW_MARGIN_PX,
    view.height - 2 * STAGE_VIEW_MARGIN_PX,
  );
  const { width: planW, height: planH } = state.plan.dimensionsMm;
  const worldX = (view.width - planW * scale) / 2;
  const worldY = (view.height - planH * scale) / 2;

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

  /**
   * Armchair glyph, seen from above: the backrest is on the downstage side
   * (bottom of the rect, away from the stage) since the audience faces
   * upstage; seat cushion and two armrests in front of it.
   */
  const renderArmchair = (
    el: StagePlanState["plan"]["background"]["elements"][number],
    g: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  ) => (
    <KonvaGroup key={el.id} x={g.xMm} y={g.yMm} listening={false}>
      {/* seat cushion */}
      <Rect
        x={g.widthMm * 0.14}
        y={g.heightMm * 0.18}
        width={g.widthMm * 0.72}
        height={g.heightMm * 0.55}
        fill={STAGE_COLORS.armchairSeat}
        cornerRadius={50}
      />
      {/* armrests */}
      <Rect
        x={0}
        y={g.heightMm * 0.18}
        width={g.widthMm * 0.14}
        height={g.heightMm * 0.62}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={30}
      />
      <Rect
        x={g.widthMm * 0.86}
        y={g.heightMm * 0.18}
        width={g.widthMm * 0.14}
        height={g.heightMm * 0.62}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={30}
      />
      {/* backrest on the downstage side (bottom) */}
      <Rect
        x={g.widthMm * 0.05}
        y={g.heightMm * 0.72}
        width={g.widthMm * 0.9}
        height={g.heightMm * 0.28}
        fill={STAGE_COLORS.armchairBack}
        cornerRadius={40}
        stroke={STAGE_COLORS.wallStroke}
        strokeWidth={20}
      />
    </KonvaGroup>
  );

  const renderBackground = () =>
    state.plan.background.elements.map((el) => {
      const g = el.geometry;
      if (el.style?.role === "armchair" && g.kind === "rect") return renderArmchair(el, g);
      if (el.semantics.type === "wall" && g.kind === "rect") {
        return (
          <Rect
            key={el.id}
            x={g.xMm}
            y={g.yMm}
            width={g.widthMm}
            height={g.heightMm}
            stroke={STAGE_COLORS.wallStroke}
            fill={STAGE_COLORS.wallFill}
            strokeWidth={20}
            listening={false}
          />
        );
      }
      if (g.kind === "rect") {
        return (
          <Rect
            key={el.id}
            x={g.xMm}
            y={g.yMm}
            width={g.widthMm}
            height={g.heightMm}
            stroke={STAGE_COLORS.backgroundStroke}
            fill={STAGE_COLORS.backgroundFill}
            listening={false}
          />
        );
      }
      if (g.kind === "path") {
        // the stage-front line delimits the downstage edge: open, thick, dark
        if (el.style?.role === "stageFront") {
          // non-wall delimitation: 5 cm thick line
          return (
            <Line
              key={el.id}
              points={g.points.flatMap((p) => [p.xMm, p.yMm])}
              closed={false}
              stroke={STAGE_COLORS.wallStroke}
              strokeWidth={50}
              listening={false}
            />
          );
        }
        return (
          <Line
            key={el.id}
            points={g.points.flatMap((p) => [p.xMm, p.yMm])}
            closed
            stroke={STAGE_COLORS.backgroundStroke}
            fill={STAGE_COLORS.backgroundFill}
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

  // movement-cue edit mode (#249): a movement cue is selected — only its
  // from/to ghosts are selectable and movable
  const editMode = Boolean(props.focusMovementCue) && editable;

  const renderElement = (el: StagePlanState["elements"][number]) => {
    const isSelected = el.id === selectedId;
    const isHovered = el.id === hoveredId;
    // when a movement cue is focused (#249), all OTHER objects are dimmed
    const dimmed = Boolean(props.focusMovementCue && el.id !== props.focusMovementCue.elementId);
    // while the playhead is inside one of the element's movement cues, the
    // rendered pose interpolates along the cue (visual only, not committed)
    const activeMove = props.activeMovementByElement?.get(el.id);
    const pose = activeMove ? lerpPose(activeMove.from, activeMove.to, activeMove.progress) : null;
    const stroke = isSelected
      ? STAGE_COLORS.selected
      : isHovered
        ? STAGE_COLORS.hover
        : "transparent";
    const strokeWidth = isSelected ? 60 : isHovered ? 30 : 0;
    // labels appear only on hover of an unselected element
    const showLabel = isHovered && !isSelected;
    // the model stores the element CENTER (xMm, yMm). The glyph is drawn
    // centered at the local origin, so the node sits at the center with NO
    // offset: the glyph center then stays exactly at (xMm, yMm) at ANY
    // rotation, and rotation pivots around the center
    // the active configuration (#238) drives the rendered dimensions/color
    const cfg = activeConfiguration(el);
    const w = cfg?.widthMm ?? el.widthMm ?? 800;
    const h = cfg?.heightMm ?? el.heightMm ?? 600;
    const bodyColor =
      el.kind === "character"
        ? (cfg?.color ?? STAGE_COLORS.character)
        : (cfg?.color ?? el.color ?? STAGE_COLORS.prop);
    const common = {
      id: el.id,
      x: pose?.xMm ?? el.xMm,
      y: pose?.yMm ?? el.yMm,
      offsetX: 0,
      offsetY: 0,
      rotation: pose?.rotationDeg ?? el.rotationDeg ?? 0,
      // in movement-cue edit mode, regular elements are not movable
      draggable: editable && !el.locked && !editMode,
      // alpha + greyscale on every object except the focused cue's element
      opacity: dimmed ? 0.35 : 1,
      filters: dimmed ? [Konva.Filters.Grayscale] : undefined,
      // live snapping during the drag (not only on release). Konva calls
      // dragBoundFunc with ABSOLUTE (stage px) positions, so convert to the
      // world group's mm space, snap there, and convert back.
      dragBoundFunc: editable && props.snapEnabled ? makeSnapDragBound(props.gridMm) : undefined,
      onMouseEnter: () => {
        if (editable) setHoveredId(el.id);
      },
      onMouseLeave: () => {
        if (editable) setHoveredId(null);
      },
      onClick: (e: Konva.KonvaEventObject<MouseEvent>) => {
        e.cancelBubble = true;
        // in movement-cue edit mode, regular elements are not selectable
        if (!editMode) props.onSelect(el.id);
      },
      onTap: (e: Konva.KonvaEventObject<TouchEvent>) => {
        e.cancelBubble = true;
        if (!editMode) props.onSelect(el.id);
      },
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        props.onLiveChange?.(el.id, {
          xMm: Math.round(e.target.x()),
          yMm: Math.round(e.target.y()),
        });
      },
      onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
        // node x/y IS the element center (the model's xMm/yMm)
        props.onMove(el.id, Math.round(e.target.x()), Math.round(e.target.y()));
      },
      onTransform: (e: Konva.KonvaEventObject<Event>) => {
        const node = e.target as Konva.Shape;
        props.onLiveChange?.(el.id, {
          xMm: Math.round(node.x()),
          yMm: Math.round(node.y()),
          rotationDeg: Math.round(node.rotation()),
        });
      },
      onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
        const node = e.target as Konva.Shape;
        const newW =
          el.kind !== "character" && el.widthMm !== undefined
            ? Math.max(1, Math.round(el.widthMm * node.scaleX()))
            : w;
        const newH =
          el.kind !== "character" && el.heightMm !== undefined
            ? Math.max(1, Math.round(el.heightMm * node.scaleY()))
            : h;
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
        if (el.kind !== "character" && el.widthMm !== undefined) patch.widthMm = newW;
        if (el.kind !== "character" && el.heightMm !== undefined) patch.heightMm = newH;
        node.scaleX(1);
        node.scaleY(1);
        props.onTransformEnd(el.id, patch);
      },
    };
    if (el.kind === "character") {
      const r = w / 2;
      const accessory = findVisual(cfg?.visualId ?? "")?.accessory;
      return (
        <KonvaGroup key={el.id} {...common}>
          <CharacterMarkerNodes
            r={r}
            color={bodyColor}
            accessory={accessory}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
          {/* orientation arrow: scene-graph overlay added a posteriori, not
              part of the character visual itself — points downstage (+y) at
              rotation 0, inside the marker circle */}
          <Line
            points={[0, r * 0.98, -r * 0.22, r * 0.72, r * 0.22, r * 0.72]}
            closed
            fill={STAGE_COLORS.label}
            listening={false}
          />
          {showLabel ? (
            <Text
              text={el.label}
              fontSize={220}
              fill={STAGE_COLORS.label}
              x={-w}
              y={-r - 300}
              width={2 * w}
              align="center"
              listening={false}
            />
          ) : null}
        </KonvaGroup>
      );
    }
    return (
      <KonvaGroup key={el.id} {...common}>
        <PropShapeNodes
          w={w}
          h={h}
          color={bodyColor}
          visualId={cfg?.visualId ?? "prop-rect"}
          stroke={stroke}
          strokeWidth={strokeWidth}
          params={cfg?.params}
        />
        {showLabel ? (
          <Text
            text={el.label}
            fontSize={260}
            fill="#ffffff"
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            align="center"
            verticalAlign="middle"
            listening={false}
          />
        ) : null}
      </KonvaGroup>
    );
  };

  // y of the stage-front line: separates the grey stage area from the audience
  const frontEl = state.plan.background.elements.find((el) => el.style?.role === "stageFront");
  const stageFrontY =
    frontEl && frontEl.geometry.kind === "path"
      ? (frontEl.geometry.points[0]?.yMm ?? planH)
      : planH;

  // off-stage elements (onStage === false, #238) are not rendered in the 2D
  const onStageElements = state.elements.filter((el) => el.onStage !== false);
  const propsLayer = onStageElements.filter((el) => el.layer === "props");
  const charactersLayer = onStageElements.filter((el) => el.layer === "characters");

  // ghost of a movement cue's pose (#249): the element's visual at from/to,
  // dashed outline, non-interactive
  // ghost of a movement cue endpoint (#249): BLACK, and in edit mode it is
  // the draggable handle that moves the endpoint
  const renderGhost = (
    el: StagePlanState["elements"][number],
    pose: Pose,
    suffix: "from" | "to",
  ) => {
    const cfg = activeConfiguration(el);
    const w = cfg?.widthMm ?? el.widthMm ?? 800;
    const h = cfg?.heightMm ?? el.heightMm ?? 600;
    const ghostColor = STAGE_COLORS.wallFill; // black
    return (
      <KonvaGroup
        key={`ghost-${suffix}-${el.id}`}
        id={`ghost-${suffix}-${el.id}`}
        x={pose.xMm}
        y={pose.yMm}
        rotation={pose.rotationDeg}
        opacity={0.45}
        draggable={editMode}
        dragBoundFunc={editMode && props.snapEnabled ? makeSnapDragBound(props.gridMm) : undefined}
        onDragMove={(e: Konva.KonvaEventObject<DragEvent>) => {
          // live update so the trajectory follows the ghost in real time
          setLiveGhost({
            which: suffix,
            pose: {
              xMm: Math.round(e.target.x()),
              yMm: Math.round(e.target.y()),
              rotationDeg: Math.round(e.target.rotation()),
            },
          });
        }}
        onDragEnd={(e: Konva.KonvaEventObject<DragEvent>) => {
          const pose = {
            xMm: Math.round(e.target.x()),
            yMm: Math.round(e.target.y()),
            rotationDeg: Math.round(e.target.rotation()),
          };
          setLiveGhost(null);
          props.onGhostMove?.(suffix, pose);
        }}
        onMouseEnter={(e) => {
          if (editMode) e.target.getStage()!.container().style.cursor = "move";
        }}
        onMouseLeave={(e) => {
          if (editMode) e.target.getStage()!.container().style.cursor = "default";
        }}
      >
        {el.kind === "character" ? (
          <CharacterMarkerNodes
            r={w / 2}
            color={ghostColor}
            accessory={findVisual(cfg?.visualId ?? "")?.accessory}
            stroke={ghostColor}
            strokeWidth={60}
          />
        ) : (
          <PropShapeNodes
            w={w}
            h={h}
            color={ghostColor}
            visualId={cfg?.visualId ?? "prop-rect"}
            stroke={ghostColor}
            strokeWidth={60}
            params={cfg?.params}
          />
        )}
      </KonvaGroup>
    );
  };
  const focusEl = props.focusMovementCue
    ? state.elements.find((el) => el.id === props.focusMovementCue?.elementId)
    : undefined;

  return (
    <div
      ref={wrapRef}
      className={styles.canvas}
      role="application"
      aria-label={props.label}
      tabIndex={editable ? 0 : -1}
      onKeyDown={props.onKeyDown}
    >
      {!size ? (
        // container not measured yet: show a loader instead of a mis-scaled plan
        <div className={styles.loader}>
          <DotsLoader size="xlarge" />
        </div>
      ) : (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          onMouseDown={handleStageMouseDown}
          onTouchStart={handleStageMouseDown}
        >
          <Layer>
            <KonvaGroup x={worldX} y={worldY} scaleX={scale} scaleY={scale}>
              {/* floor: whole plan in the audience color… */}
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
              {/* …then the stage playing area (above the stage-front line) in grey */}
              <Rect
                x={0}
                y={0}
                width={planW}
                height={stageFrontY}
                fill={STAGE_COLORS.stageFloorFill}
                listening={false}
              />
              {renderBackground()}
              {propsLayer.map(renderElement)}
              {charactersLayer.map(renderElement)}
              {/* from/to ghosts + trajectory of the selected movement cue
                  (#249): only the focused element gets ghosts; the line with
                  an arrowhead shows the from -> to path */}
              {props.focusMovementCue && focusEl ? (
                <>
                  {/* liveGhost makes both the dragged ghost and the trajectory
                      follow the pointer in real time */}
                  {renderGhost(
                    focusEl,
                    liveGhost?.which === "from" ? liveGhost.pose : props.focusMovementCue.from,
                    "from",
                  )}
                  {renderGhost(
                    focusEl,
                    liveGhost?.which === "to" ? liveGhost.pose : props.focusMovementCue.to,
                    "to",
                  )}
                  <MovementTrajectory
                    from={
                      liveGhost?.which === "from" ? liveGhost.pose : props.focusMovementCue.from
                    }
                    to={liveGhost?.which === "to" ? liveGhost.pose : props.focusMovementCue.to}
                  />
                </>
              ) : null}
            </KonvaGroup>
            {editable ? (
              <Transformer
                ref={transformerRef}
                rotateEnabled
                // no resize from the 2D view: dimensions come from the
                // element's active configuration (#238), edited in the
                // configuration dialog
                resizeEnabled={false}
              />
            ) : null}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

export default BlockingStageCanvas;
