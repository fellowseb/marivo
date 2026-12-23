import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Group as KonvaGroup, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import Konva from "konva";
import DotsLoader from "../../components/dots-loader.component";
import { STAGE_COLORS, STAGE_VIEW_MARGIN_PX, stageDevicePixelRatio } from "./blocking.config";
import { currentLineColors } from "./blocking-colors.lib";
import {
  activeConfiguration,
  fitScalePxPerMm,
  openingsOf,
  sceneBoundsMm,
  snapMmToGrid,
  wallDrawSegments,
} from "./stage-state.lib";
import {
  DEFAULT_CHARACTER_VISUAL_ID,
  DEFAULT_PROP_VISUAL_ID,
  findVisual,
} from "./blocking-visuals.lib";
import {
  CharacterMarkerNodes,
  ProjectedModelNodes,
  PropShapeNodes,
  seatTopDownShapes,
  SeatShapeNodes,
} from "./blocking-visual-render";
import {
  KIND_DEFAULT_COLORS,
  OBJECT_HEIGHTS,
  projectEmissionTopDown,
  resolveParamColor,
  SCENE_COLORS,
} from "./blocking-3d.lib";
import { emitModel, ITEM_MODELS, type ModelEmission } from "./blocking-models.lib";
import { boxPrism, cylinderPrism } from "@marivo/floorplan";
import { floorMaterialColor, toPackageFloorplan } from "./floorplan-bridge.lib";
import type { Pose } from "./blocking.models";
import type { ElementConfiguration, StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-viewer.module.css";
import BlockingZoomControls from "./blocking-zoom-controls.component";
import { REFRAME_VIEW, ZOOM_STEP, zoomBy, zoomedFit, type ZoomView } from "./stage-zoom.lib";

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
  /** show the snap-grid overlay on the plan (#312) */
  showGrid?: boolean;
  /** simplified B&W render mode (#330 phase 3): boxes/circles instead of catalog visuals */
  simplified?: boolean;
  /** edit mode: drag & drop, selection, transformer */
  editable: boolean;
  /** items are draggable only in stage-item-selected mode (#293) */
  itemsMovable?: boolean;
  /** elements covered by a movement at the playhead are not movable (#293, option A) */
  blockedMoveIds?: ReadonlySet<string>;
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
  /**
   * resolved pose per element at the playhead (#249): interpolated inside a
   * movement cue, KEPT at the cue's end pose after it — so any jump to a
   * timestamp, however far, resolves the correct position
   */
  poseByElement?: Map<string, Pose>;
  /** ids of the stage elements currently speaking (accent border) (#249) */
  speakingElementIds?: ReadonlySet<string>;
  /** drag of a from/to ghost in movement-cue edit mode (#249) */
  onGhostMove?: (which: "from" | "to", pose: Pose) => void;
  /**
   * prop placement draft (#330): a ghost footprint follows the cursor and a
   * click on the plan places the prop at the snapped point
   */
  placementDraft?: { widthMm: number; heightMm: number } | null;
  onPlaceDraft?: (xMm: number, yMm: number) => void;
}

/**
 * Emission for a stage element (#339): the catalog model when one exists,
 * else the same fallback shapes the 3D view uses (box prop, cylinder body +
 * sphere head). Emitted at the local origin with no rotation — the Konva
 * group carries position/rotation — then projected top-down for the 2D view.
 */
function elementEmission(
  el: StagePlanState["elements"][number],
  cfg: ElementConfiguration | undefined,
  w: number,
  h: number,
): ModelEmission {
  const visualId =
    cfg?.visualId ??
    (el.kind === "character" ? DEFAULT_CHARACTER_VISUAL_ID : DEFAULT_PROP_VISUAL_ID);
  const item = findVisual(visualId);
  const model = ITEM_MODELS[visualId];
  const kindDefault = KIND_DEFAULT_COLORS[el.kind] ?? SCENE_COLORS.prop;
  if (model && item) {
    return emitModel(model, {
      id: el.id,
      cx: 0,
      cy: 0,
      widthMm: w,
      heightMm: h,
      rotationDeg: 0,
      refWidthMm: item.defaultWidthMm,
      refHeightMm: item.defaultHeightMm,
      resolveColor: (param) => resolveParamColor(param, cfg, item, kindDefault),
    });
  }
  if (el.kind === "character") {
    const headId = `${el.id}-head`;
    return {
      faces: cylinderPrism({
        id: el.id,
        cx: 0,
        cy: 0,
        radius: w / 2,
        height: OBJECT_HEIGHTS.characterBody,
        sides: 10,
      }),
      billboards: [
        {
          id: headId,
          center: {
            x: 0,
            y: 0,
            z: OBJECT_HEIGHTS.characterBody + OBJECT_HEIGHTS.characterHeadRadius,
          },
          radius: OBJECT_HEIGHTS.characterHeadRadius,
        },
      ],
      colors: new Map([[el.id, SCENE_COLORS.character]]),
      circleColors: new Map([[headId, SCENE_COLORS.characterHead]]),
      topMm: OBJECT_HEIGHTS.characterBody + 2 * OBJECT_HEIGHTS.characterHeadRadius,
    };
  }
  return {
    faces: boxPrism({ id: el.id, cx: 0, cy: 0, width: w, depth: h, height: OBJECT_HEIGHTS.prop }),
    billboards: [],
    colors: new Map([[el.id, SCENE_COLORS.prop]]),
    circleColors: new Map(),
    topMm: OBJECT_HEIGHTS.prop,
  };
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
  // cursor position (plan mm) while a placement draft is armed (#330)
  const [draftCursor, setDraftCursor] = useState<{ x: number; y: number } | null>(null);
  // user zoom on top of the fit projection (#360): steps around the
  // viewport center; reframe restores the plain fit
  const [zoomView, setZoomView] = useState<ZoomView>(REFRAME_VIEW);
  // in movement-cue edit mode, which ghost (from/to) is selected — the
  // transformer attaches to it so its rotation can be edited too
  const [selectedGhost, setSelectedGhost] = useState<"from" | "to" | null>(null);
  // reset ghost selection / live pose when the focused cue changes or exits
  useEffect(() => {
    setSelectedGhost(null);
    setLiveGhost(null);
  }, [props.focusMovementCue]);

  // HiDPI sharpness (#211): Konva.pixelRatio is captured from
  // window.devicePixelRatio once at import; re-apply the CURRENT ratio to
  // the layer canvases whenever it changes (browser zoom, monitor move) —
  // same backing-store fix as the timeline canvas
  const [dpr, setDpr] = useState(() => stageDevicePixelRatio());
  useEffect(() => {
    const sync = () => setDpr(stageDevicePixelRatio());
    let mq: MediaQueryList | null = null;
    // a resolution media query fires exactly when the dpr changes
    // (jsdom has no matchMedia: fall back to resize only)
    const onMqChange = () => {
      sync();
      arm();
    };
    const arm = () => {
      if (typeof window.matchMedia !== "function") return;
      mq?.removeEventListener("change", onMqChange);
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener("change", onMqChange);
    };
    arm();
    window.addEventListener("resize", sync); // fallback for older engines
    return () => {
      window.removeEventListener("resize", sync);
      mq?.removeEventListener("change", onMqChange);
    };
  }, []);
  useEffect(() => {
    Konva.pixelRatio = dpr;
    stageRef.current?.getLayers().forEach((layer) => {
      layer.getCanvas().setPixelRatio(dpr);
      layer.batchDraw();
    });
  }, [dpr]);

  // measure the container; Konva needs explicit pixel sizes
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      // clientWidth/Height exclude the border, so the Stage fits exactly
      // inside the wrapper instead of painting over its border
      setSize({
        width: Math.max(50, el.clientWidth),
        height: Math.max(50, el.clientHeight),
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
  const itemsMovable = props.itemsMovable ?? true;
  // movement-cue edit mode: a movement cue is selected — only its from/to
  // ghosts are selectable, movable AND rotatable
  const editMode = Boolean(props.focusMovementCue) && editable;
  // fit with a margin around the scene, then center the plan in the viewport
  // (view is a placeholder until the first measurement; the Stage only mounts then)
  const view = size ?? { width: 800, height: 300 };
  // fit the CONTENT bounds (#360): the plan rectangle unioned with every
  // rendered item (walls, floorplan objects, placed elements), so the
  // reframe button really shows the whole scene — items outside the plan
  // dimensions are not cut off. Identical to the plan-rect fit when
  // nothing overflows it.
  const bounds = sceneBoundsMm(state);
  const contentW = Math.max(1, bounds.maxX - bounds.minX);
  const contentH = Math.max(1, bounds.maxY - bounds.minY);
  const baseScale = fitScalePxPerMm(
    { width: contentW, height: contentH },
    view.width - 2 * STAGE_VIEW_MARGIN_PX,
    view.height - 2 * STAGE_VIEW_MARGIN_PX,
  );
  const { width: planW, height: planH } = state.plan.dimensionsMm;
  const baseFit = {
    scale: baseScale,
    offsetX: (view.width - contentW * baseScale) / 2 - bounds.minX * baseScale,
    offsetY: (view.height - contentH * baseScale) / 2 - bounds.minY * baseScale,
  };
  // effective world transform: the fit projection with the user zoom applied
  const {
    scale,
    offsetX: worldX,
    offsetY: worldY,
  } = zoomedFit(baseFit, view.width, view.height, zoomView);

  // attach the transformer to the selected node — the selected element, or
  // the selected from/to ghost in movement-cue edit mode (rotation editing)
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    let node: Konva.Node | null = null;
    if (editMode && selectedGhost && props.focusMovementCue) {
      node =
        stageRef.current?.findOne(
          `#ghost-${selectedGhost}-${CSS.escape(props.focusMovementCue.elementId)}`,
        ) ?? null;
    } else if (!editMode && selectedId && !props.blockedMoveIds?.has(selectedId)) {
      node = stageRef.current?.findOne(`#${CSS.escape(selectedId)}`) ?? null;
    }
    transformer.nodes(node ? [node as Konva.Shape] : []);
    transformer.getLayer()?.batchDraw();
  }, [
    selectedId,
    state.elements,
    editMode,
    selectedGhost,
    props.focusMovementCue,
    props.blockedMoveIds,
  ]);

  /** pointer position in plan mm (world group transform applied) */
  const pointerMm = (e: Konva.KonvaEventObject<MouseEvent>): { x: number; y: number } | null => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return null;
    return { x: (pos.x - worldX) / scale, y: (pos.y - worldY) / scale };
  };

  /** grid-snapped placement point for the armed draft (#330) */
  const draftPoint = (p: { x: number; y: number }): { x: number; y: number } =>
    props.snapEnabled
      ? { x: snapMmToGrid(p.x, props.gridMm), y: snapMmToGrid(p.y, props.gridMm) }
      : { x: Math.round(p.x), y: Math.round(p.y) };

  const handleStageMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    // armed placement draft: a click anywhere on the plan places the prop
    if (props.placementDraft && props.onPlaceDraft) {
      const p = pointerMm(e);
      if (p) {
        const snapped = draftPoint(p);
        props.onPlaceDraft(snapped.x, snapped.y);
        setDraftCursor(null);
      }
      return;
    }
    if (e.target === e.target.getStage()) {
      props.onSelect(null);
      setSelectedGhost(null);
    }
  };

  // Derived areas (#330, renamed #356): polygons recomputed from the wall topology, used
  // to tint floors that carry a material. Memoized on the persisted floorplan.
  const derivedAreas = useMemo(
    () => toPackageFloorplan(state.plan.floorplan).getRooms(),
    [state.plan.floorplan],
  );

  /**
   * Floorplan renderer (#330): center-line walls drawn as thick lines
   * (square caps cover the butt joints at corners), role-tagged walls keep
   * their special look (stage-front line, dashed area separators), and
   * non-wall objects (audience seating) keep the armchair glyph. Area floor
   * polygons are derived client-side and rendered by the #330 editor.
   */
  const renderFloorplan = () => {
    const fp = state.plan.floorplan;
    return (
      <>
        {derivedAreas.map((area) => {
          const color = floorMaterialColor(area.data?.floorMaterial);
          if (!color) return null;
          return (
            <Line
              key={`area-${area.id}`}
              points={area.polygon.flatMap((p) => [p.x, p.y])}
              closed
              fill={color}
              opacity={0.35}
              listening={false}
            />
          );
        })}
        {fp.walls.map((w) => {
          const role = w.data?.style?.role;
          const points = [w.a.x, w.a.y, w.b.x, w.b.y];
          if (role === "stageFront") {
            // non-wall delimitation of the downstage edge: 5 cm thick line
            return (
              <Line
                key={w.id}
                points={points}
                stroke={STAGE_COLORS.wallStroke}
                strokeWidth={50}
                listening={false}
              />
            );
          }
          if (role === "separator") {
            // non-structural, dashed
            return (
              <Line
                key={w.id}
                points={points}
                stroke={STAGE_COLORS.backgroundStroke}
                strokeWidth={50}
                dash={[300, 150]}
                lineCap="round"
                listening={false}
              />
            );
          }
          if (w.data?.semantics?.type === "curtain") {
            // curtain (#356): soft delimitation, velvet red dashes
            return (
              <Line
                key={w.id}
                points={points}
                stroke={STAGE_COLORS.curtain}
                strokeWidth={50}
                dash={[300, 150]}
                lineCap="round"
                listening={false}
              />
            );
          }
          const isWall = w.data?.semantics?.type === "wall";
          const stroke = isWall ? STAGE_COLORS.wallStroke : STAGE_COLORS.backgroundStroke;
          // openings (#330): stroke the solid segments around the gaps; doors
          // leave the gap empty, windows keep a thin center line
          const own = openingsOf(state).filter((o) => o.wallId === w.id);
          if (own.length === 0) {
            return (
              <Line
                key={w.id}
                points={points}
                stroke={stroke}
                strokeWidth={w.thickness}
                lineCap="square"
                listening={false}
              />
            );
          }
          return (
            <KonvaGroup key={w.id}>
              {wallDrawSegments(w, own, w.thickness / 2).map((seg, i) =>
                seg.kind === "solid" ? (
                  <Line
                    key={i}
                    points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                    stroke={stroke}
                    strokeWidth={w.thickness}
                    lineCap="square"
                    listening={false}
                  />
                ) : seg.opening.kind === "window" ? (
                  <Line
                    key={i}
                    points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                    stroke={STAGE_COLORS.backgroundStroke}
                    strokeWidth={20}
                    listening={false}
                  />
                ) : null,
              )}
            </KonvaGroup>
          );
        })}
        {fp.objects.map((obj) =>
          props.simplified ? (
            <SeatShapeNodes key={obj.id} obj={obj} simplified />
          ) : (
            /* seats render as the top-down projection of the same armchair
               model the 3D view uses (#339) */
            <ProjectedModelNodes key={obj.id} shapes={seatTopDownShapes(obj)} />
          ),
        )}
      </>
    );
  };

  const renderElement = (el: StagePlanState["elements"][number]) => {
    const isSelected = el.id === selectedId;
    const isHovered = el.id === hoveredId;
    // when a movement cue is focused (#249), all OTHER objects are dimmed
    const dimmed = Boolean(props.focusMovementCue && el.id !== props.focusMovementCue.elementId);
    // resolved pose at the playhead (visual only, not committed): inside a
    // movement cue the element is interpolated; after the cue it stays at the
    // cue's end pose until the next movement (#249)
    const pose = props.poseByElement?.get(el.id) ?? null;
    // the currently speaking character(s) get an accent border (#249), same
    // color as the current line in the Script viewer, taking precedence over
    // selection/hover
    const isSpeaking = props.speakingElementIds?.has(el.id) ?? false;
    const stroke = isSpeaking
      ? currentLineColors().stroke
      : isSelected
        ? STAGE_COLORS.selected
        : isHovered
          ? STAGE_COLORS.hover
          : "transparent";
    const strokeWidth = isSpeaking || isSelected ? 60 : isHovered ? 30 : 0;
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
      draggable:
        editable && itemsMovable && !el.locked && !editMode && !props.blockedMoveIds?.has(el.id),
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
    // top-down projection of the same model the 3D view renders (#339);
    // the simplified B&W mode keeps its symbolic glyphs
    const projected = props.simplified
      ? null
      : projectEmissionTopDown(elementEmission(el, cfg, w, h));
    if (el.kind === "character") {
      const r = w / 2;
      const accessory = findVisual(cfg?.visualId ?? "")?.accessory;
      return (
        <KonvaGroup key={el.id} {...common}>
          {projected ? (
            <ProjectedModelNodes shapes={projected} stroke={stroke} strokeWidth={strokeWidth} />
          ) : (
            <CharacterMarkerNodes
              r={r}
              color={bodyColor}
              accessory={accessory}
              stroke={stroke}
              strokeWidth={strokeWidth}
              simplified={props.simplified}
            />
          )}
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
        {projected ? (
          <ProjectedModelNodes shapes={projected} stroke={stroke} strokeWidth={strokeWidth} />
        ) : (
          <PropShapeNodes
            w={w}
            h={h}
            color={bodyColor}
            visualId={cfg?.visualId ?? "prop-rect"}
            stroke={stroke}
            strokeWidth={strokeWidth}
            params={cfg?.params}
            simplified={props.simplified}
          />
        )}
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
  const frontWall = state.plan.floorplan.walls.find((w) => w.data?.style?.role === "stageFront");
  const stageFrontY = frontWall ? frontWall.a.y : planH;

  // snap-grid overlay over the whole visible plane (world mm, aligned to the
  // plan origin), toggled from the 2D view cog menu (#312)
  const visibleGridLines = useMemo(() => {
    if (!props.showGrid || !(props.gridMm > 0) || scale <= 0) return [];
    const g = props.gridMm;
    const minX = -worldX / scale;
    const maxX = (view.width - worldX) / scale;
    const minY = -worldY / scale;
    const maxY = (view.height - worldY) / scale;
    const lines: number[][] = [];
    for (let x = Math.ceil(minX / g) * g; x <= maxX; x += g) lines.push([x, minY, x, maxY]);
    for (let y = Math.ceil(minY / g) * g; y <= maxY; y += g) lines.push([minX, y, maxX, y]);
    return lines;
  }, [props.showGrid, props.gridMm, scale, worldX, worldY, view.width, view.height]);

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
        onClick={(e: Konva.KonvaEventObject<MouseEvent>) => {
          // in edit mode a ghost click selects the ghost (for the transformer
          // rotation handle), NOT an element
          if (editMode) {
            e.cancelBubble = true;
            setSelectedGhost(suffix);
          }
        }}
        onTap={(e: Konva.KonvaEventObject<TouchEvent>) => {
          if (editMode) {
            e.cancelBubble = true;
            setSelectedGhost(suffix);
          }
        }}
        onTransform={(e: Konva.KonvaEventObject<Event>) => {
          // live: the trajectory follows the rotation in real time
          const node = e.target as Konva.Shape;
          setLiveGhost({
            which: suffix,
            pose: {
              xMm: Math.round(node.x()),
              yMm: Math.round(node.y()),
              rotationDeg: Math.round(node.rotation()),
            },
          });
        }}
        onTransformEnd={(e: Konva.KonvaEventObject<Event>) => {
          // commit the endpoint pose, rotation included
          const node = e.target as Konva.Shape;
          node.scaleX(1);
          node.scaleY(1);
          const pose = {
            xMm: Math.round(node.x()),
            yMm: Math.round(node.y()),
            rotationDeg: Math.round(node.rotation()),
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
            simplified={props.simplified}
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
            simplified={props.simplified}
          />
        )}
      </KonvaGroup>
    );
  };
  const focusEl = props.focusMovementCue
    ? state.elements.find((el) => el.id === props.focusMovementCue?.elementId)
    : undefined;

  const zoomIn = () => setZoomView((v) => zoomBy(v, ZOOM_STEP));
  const zoomOut = () => setZoomView((v) => zoomBy(v, 1 / ZOOM_STEP));
  const reframe = () => setZoomView(REFRAME_VIEW);

  return (
    <div
      ref={wrapRef}
      className={styles.canvas}
      role="application"
      aria-label={props.label}
      tabIndex={editable ? 0 : -1}
      onKeyDown={props.onKeyDown}
    >
      <BlockingZoomControls onZoomIn={zoomIn} onZoomOut={zoomOut} onReframe={reframe} />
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
          onMouseMove={(e) => {
            if (!props.placementDraft) return;
            setDraftCursor(pointerMm(e));
          }}
          onMouseLeave={() => setDraftCursor(null)}
        >
          <Layer>
            {/* infinite plane: the beige background fills the whole viewport,
                no bounded square and no border */}
            <Rect
              x={0}
              y={0}
              width={size.width}
              height={size.height}
              fill={STAGE_COLORS.floorFill}
              listening={false}
            />
            <KonvaGroup name="world" x={worldX} y={worldY} scaleX={scale} scaleY={scale}>
              {/* stage playing area (above the stage-front line) in grey; only
                when a stage-front line exists — otherwise the user has not
                defined the stage area yet */}
              {frontWall ? (
                <Rect
                  x={0}
                  y={0}
                  width={planW}
                  height={stageFrontY}
                  fill={STAGE_COLORS.stageFloorFill}
                  listening={false}
                />
              ) : null}
              {/* snap-grid overlay over the visible plane */}
              {visibleGridLines.map((pts, i) => (
                <Line
                  key={i}
                  points={pts}
                  stroke={STAGE_COLORS.grid}
                  strokeWidth={10}
                  opacity={0.35}
                  listening={false}
                />
              ))}
              {renderFloorplan()}
              {propsLayer.map(renderElement)}
              {charactersLayer.map(renderElement)}
              {/* placement draft ghost (#330): dashed footprint at the cursor */}
              {props.placementDraft && draftCursor
                ? (() => {
                    const p = draftPoint(draftCursor);
                    const w = props.placementDraft.widthMm;
                    const h = props.placementDraft.heightMm;
                    return (
                      <Rect
                        x={p.x - w / 2}
                        y={p.y - h / 2}
                        width={w}
                        height={h}
                        stroke={STAGE_COLORS.current}
                        strokeWidth={40}
                        dash={[200, 100]}
                        fill={STAGE_COLORS.current}
                        opacity={0.35}
                        listening={false}
                      />
                    );
                  })()
                : null}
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
