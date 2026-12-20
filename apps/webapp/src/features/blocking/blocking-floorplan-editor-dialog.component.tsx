import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type Konva from "konva";
import { Circle, Group as KonvaGroup, Layer, Line, Rect, Stage } from "react-konva";
import { dist, type Vec2 } from "@marivo/floorplan";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import { STAGE_COLORS } from "./blocking.config";
import { SeatShapeNodes } from "./blocking-visual-render";
import {
  FLOOR_MATERIALS,
  FloorplanEditorHistory,
  floorMaterialColor,
  fromPackageFloorplan,
  makeSeatObject,
  roomAtPoint,
  toPackageFloorplan,
  vertexNear,
  wallMidpoint,
  type EditorFloorplan,
} from "./floorplan-bridge.lib";
import {
  ROOM_TEMPLATES,
  findTemplate,
  templateWallsAt,
  type RoomTemplate,
} from "./room-templates.lib";
import type { PlanObject, StagePlanState } from "./stage-plan.models";
import {
  DEFAULT_STAGE_GRID_MM,
  WALL_THICKNESS_MM,
  fitScalePxPerMm,
  snapMmToGrid,
} from "./stage-state.lib";
import styles from "./blocking-floorplan-editor-dialog.module.css";

/**
 * Topology-based floorplan editor (#330): walls are center-lines edited through
 * the @marivo/floorplan model, so stretching a wall reshapes the derived rooms
 * and their floor materials follow. Rooms can be selected, renamed, given a
 * floor material and dragged as a unit (neighbouring rooms stretch). Seats are
 * placed as floorplan objects. Changes are local until "Save".
 * Snapping (grid, existing vertices, orthogonal wall/room moves) is on by
 * default; holding Alt bypasses it. Hovering a wall highlights it with a
 * halo and shows a grab cursor (grabbing while dragging, crosshair in the
 * draw/place tools).
 */

type EditMode = "select" | "drawWall" | "drawSeparator" | "placeSeat" | "placeTemplate";
type Selection = { kind: "wall" | "room" | "object"; id: string } | null;
/** what the cursor hovers in select mode (drives halo + grab cursor) */
type HoverTarget = { kind: "wall" | "vertex" | "object"; id: string } | null;

export interface FloorplanEditorDialogProps {
  state: StagePlanState;
  onClose: () => void;
  onSave: (next: StagePlanState) => void;
}

/** fixed CSS box of the editor canvas (px); the plan is fit inside, centered */
export const EDITOR_CANVAS_W = 760;
export const EDITOR_CANVAS_H = 540;

/** empty margin (px) kept around the plan drawing inside the editor canvas */
export const CANVAS_MARGIN_PX = 24;

/** Fit transform: the plan is centered in the canvas with a margin around it. */
export function editorFit(dims: { width: number; height: number }) {
  const scale = fitScalePxPerMm(
    dims,
    EDITOR_CANVAS_W - 2 * CANVAS_MARGIN_PX,
    EDITOR_CANVAS_H - 2 * CANVAS_MARGIN_PX,
  );
  return {
    scale,
    offsetX: (EDITOR_CANVAS_W - dims.width * scale) / 2,
    offsetY: (EDITOR_CANVAS_H - dims.height * scale) / 2,
  };
}

const NODE_TOL_MM = 300; // vertex handle grab tolerance
const HIT_TOL_MM = 150; // wall hit tolerance
const VERTEX_SNAP_MM = 150; // draw/drag snapping to existing vertices
const SEMANTICS_TYPES = ["wall", "door", "window"] as const;

export function FloorplanEditorDialog(props: FloorplanEditorDialogProps) {
  const { t } = useTranslation("blocking");
  const dims = props.state.plan.dimensionsMm;

  // The package model is mutable: keep it in a ref and bump `tick` to re-render.
  const fpRef = useRef<EditorFloorplan | null>(null);
  if (fpRef.current === null) {
    fpRef.current = toPackageFloorplan(props.state.plan.floorplan);
  }
  const fp = fpRef.current;
  const [, setTick] = useState(0);
  const bump = () => setTick((v) => v + 1);

  // Objects live outside the package model: local draft state + a ref so
  // history snapshots always see the latest array synchronously.
  const [objects, setObjectsState] = useState<PlanObject[]>(props.state.plan.floorplan.objects);
  const objectsRef = useRef(objects);
  const applyObjects = (next: PlanObject[]) => {
    objectsRef.current = next;
    setObjectsState(next);
  };

  const historyRef = useRef<FloorplanEditorHistory | null>(null);
  if (historyRef.current === null) {
    historyRef.current = new FloorplanEditorHistory(fp, () => objectsRef.current, applyObjects);
  }
  const history = historyRef.current;

  const [mode, setMode] = useState<EditMode>("select");
  const [selection, setSelection] = useState<Selection>(null);
  const [drawStart, setDrawStart] = useState<Vec2 | null>(null);
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [roomNameDraft, setRoomNameDraft] = useState<string | null>(null);
  const [hoverTarget, setHoverTarget] = useState<HoverTarget>(null);
  const [dragging, setDragging] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  // room templates (#330 phase 2): click-to-place pending template, HTML5
  // drag & drop ghost { templateId, point } while dragging over the canvas
  const [pendingTemplateId, setPendingTemplateId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{ templateId: string; point: Vec2 } | null>(null);
  const [draggingTemplateId, setDraggingTemplateId] = useState<string | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    kind: "wall" | "vertex" | "room" | "object";
    id: string;
    startMm: Vec2;
    from?: Vec2;
    snapshot: ReturnType<EditorFloorplan["snapshot"]>;
    origObject?: PlanObject;
    moved: boolean;
  } | null>(null);

  const { scale, offsetX, offsetY } = editorFit(dims);

  const walls = fp.getWalls();
  const rooms = fp.getRooms();
  const selectedWall = selection?.kind === "wall" ? (fp.getWall(selection.id) ?? null) : null;
  const selectedRoom =
    selection?.kind === "room" ? (rooms.find((r) => r.id === selection.id) ?? null) : null;
  const selectedObject =
    selection?.kind === "object" ? (objects.find((o) => o.id === selection.id) ?? null) : null;

  // Snapping is on by default (grid, existing vertices, orthogonal wall/room
  // moves); holding Alt bypasses it. A ref, not state: handlers read it at
  // event time and it must not trigger re-renders on its own.
  const snappingRef = useRef(true);
  // display mirror of the ref, so the indicator and snap previews re-render
  const [snappingUi, setSnappingUi] = useState(true);
  const setSnapping = (on: boolean) => {
    snappingRef.current = on;
    setSnappingUi(on);
  };

  const toMm = (e: Konva.KonvaEventObject<MouseEvent>): Vec2 => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return { x: 0, y: 0 };
    return { x: (pos.x - offsetX) / scale, y: (pos.y - offsetY) / scale };
  };
  /** Integer-mm rounding, applied even when snapping is bypassed: persisted coordinates must be ints. */
  const roundMm = (p: Vec2): Vec2 => ({ x: Math.round(p.x), y: Math.round(p.y) });
  const snap = (p: Vec2): Vec2 =>
    snappingRef.current
      ? {
          x: snapMmToGrid(p.x, DEFAULT_STAGE_GRID_MM),
          y: snapMmToGrid(p.y, DEFAULT_STAGE_GRID_MM),
        }
      : roundMm(p);
  /** Draw/drag snapping: an existing vertex within tolerance wins over the grid. */
  const snapDraw = (p: Vec2): Vec2 =>
    snappingRef.current ? (vertexNear(fp, p, VERTEX_SNAP_MM) ?? snap(p)) : roundMm(p);

  /** Signed grid rounding for drag deltas (snapMmToGrid clamps negatives to 0). */
  const snapDelta = (v: number): number =>
    Math.round(v / DEFAULT_STAGE_GRID_MM) * DEFAULT_STAGE_GRID_MM;

  /**
   * Delta for wall/room drags: locked to the dominant axis and kept on the
   * grid while snapping is on; free (integer-mm) while Alt is held.
   */
  const dragDelta = (from: Vec2, to: Vec2): Vec2 => {
    const delta = { x: to.x - from.x, y: to.y - from.y };
    if (!snappingRef.current) return { x: Math.round(delta.x), y: Math.round(delta.y) };
    return Math.abs(delta.x) >= Math.abs(delta.y)
      ? { x: snapDelta(delta.x), y: 0 }
      : { x: 0, y: snapDelta(delta.y) };
  };

  /** Apply a package mutation, record it in history and re-render. */
  const mutate = (fn: () => void) => {
    fn();
    history.record();
    bump();
  };

  const endDrawChain = () => {
    setDrawStart(null);
    setMode("select");
  };

  /**
   * Stamp a room template centered on `center` (#330 phase 2): one addWalls
   * batch (endpoints weld to existing walls), then the floor material on the
   * derived room under the drop point. A single history record via mutate.
   */
  const stampTemplate = (template: RoomTemplate, center: Vec2) => {
    mutate(() => {
      fp.addWalls(templateWallsAt(template, center));
      const room = roomAtPoint(fp, center);
      if (room) {
        if (template.floorMaterial) {
          fp.setRoomData(room.id, { ...room.data, floorMaterial: template.floorMaterial });
        }
        setSelection({ kind: "room", id: room.id });
      }
    });
  };

  /**
   * DOM client coordinates -> plan mm, for HTML5 drag & drop events (the
   * Konva event path used by mouse handlers does not apply here). The Stage
   * is centered in the canvas box by flexbox.
   */
  const domToMm = (clientX: number, clientY: number): Vec2 => {
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    const stageLeft = box.left + (box.width - EDITOR_CANVAS_W) / 2;
    const stageTop = box.top + (box.height - EDITOR_CANVAS_H) / 2;
    return {
      x: (clientX - stageLeft - offsetX) / scale,
      y: (clientY - stageTop - offsetY) / scale,
    };
  };

  // ESC cancels the draw chain first, then leaves the current mode, then closes;
  // Enter ends a draw chain; Delete removes the selected wall or seat.
  // Holding Alt bypasses snapping (released on keyup or window blur).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Alt") {
        setSnapping(false);
        e.preventDefault();
        return;
      }
      if (e.key === "Escape") {
        if (drawStart) {
          endDrawChain();
        } else if (mode !== "select") {
          setMode("select");
        } else {
          props.onClose();
        }
      }
      if (e.key === "Enter" && drawStart) endDrawChain();
      if ((e.key === "Delete" || e.key === "Backspace") && selection) {
        if (selection.kind === "wall") {
          mutate(() => fp.deleteWall(selection.id));
          setSelection(null);
        } else if (selection.kind === "object") {
          mutate(() => applyObjects(objectsRef.current.filter((o) => o.id !== selection.id)));
          setSelection(null);
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt") setSnapping(true);
    };
    const onWindowBlur = () => {
      setSnapping(true);
    };
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  });

  // Reset the room name draft when the selection changes.
  useEffect(() => {
    setRoomNameDraft(null);
  }, [selection?.kind, selection?.id]);

  // Hover affordances only apply to select mode.
  useEffect(() => {
    setHoverTarget(null);
  }, [mode]);

  /** Topmost seat object whose box (plus tolerance) contains `p`, or null. */
  const objectAt = (p: Vec2): PlanObject | null =>
    [...objects]
      .reverse()
      .find(
        (o) =>
          p.x >= o.xMm - HIT_TOL_MM &&
          p.x <= o.xMm + o.widthMm + HIT_TOL_MM &&
          p.y >= o.yMm - HIT_TOL_MM &&
          p.y <= o.yMm + o.heightMm + HIT_TOL_MM,
      ) ?? null;

  /** What the cursor hovers in select mode: vertex handle, wall body or seat. */
  const computeHover = (p: Vec2): HoverTarget => {
    if (selectedWall) {
      const vertex = [selectedWall.a, selectedWall.b].find((pt) => dist(pt, p) <= NODE_TOL_MM);
      if (vertex) return { kind: "vertex", id: selectedWall.id };
    }
    const wall = fp.wallAt(p, HIT_TOL_MM);
    if (wall) return { kind: "wall", id: wall.id };
    const obj = objectAt(p);
    if (obj) return { kind: "object", id: obj.id };
    return null;
  };

  const sameHover = (a: HoverTarget, b: HoverTarget): boolean =>
    a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const raw = toMm(e);
    if (mode === "drawWall" || mode === "drawSeparator") {
      const p = snapDraw(raw);
      if (!drawStart) {
        setDrawStart(p);
        return;
      }
      if (dist(drawStart, p) > 1) {
        const role = mode === "drawSeparator" ? "roomSeparator" : undefined;
        mutate(() => {
          const wall = fp.addWall(drawStart, p, {
            thickness: WALL_THICKNESS_MM,
            data: {
              semantics: { type: role ? "generic" : "wall" },
              ...(role ? { style: { role } } : {}),
            },
          });
          if (wall) setSelection({ kind: "wall", id: wall.id });
        });
      }
      setDrawStart(p); // chain: the next wall starts where this one ended
      return;
    }
    if (mode === "placeSeat") {
      const p = snap(raw);
      mutate(() => {
        const obj = makeSeatObject(`seat-${crypto.randomUUID()}`, p);
        applyObjects([...objectsRef.current, obj]);
        setSelection({ kind: "object", id: obj.id });
      });
      return;
    }
    if (mode === "placeTemplate" && pendingTemplateId) {
      const template = findTemplate(pendingTemplateId);
      if (template) stampTemplate(template, snap(raw));
      setPendingTemplateId(null);
      setMode("select");
      return;
    }
    // select mode: vertex handle of the selected wall first, then wall body,
    // then seat object, then room, then deselect
    const p = raw;
    if (selectedWall) {
      const vertex = [selectedWall.a, selectedWall.b].find((pt) => dist(pt, p) <= NODE_TOL_MM);
      if (vertex) {
        drag.current = {
          kind: "vertex",
          id: selectedWall.id,
          startMm: p,
          from: { x: vertex.x, y: vertex.y },
          snapshot: fp.snapshot(),
          moved: false,
        };
        setDragging(true);
        return;
      }
    }
    const wall = fp.wallAt(p, HIT_TOL_MM);
    if (wall) {
      setSelection({ kind: "wall", id: wall.id });
      drag.current = {
        kind: "wall",
        id: wall.id,
        startMm: p,
        snapshot: fp.snapshot(),
        moved: false,
      };
      setDragging(true);
      return;
    }
    const obj = objectAt(p);
    if (obj) {
      setSelection({ kind: "object", id: obj.id });
      drag.current = {
        kind: "object",
        id: obj.id,
        startMm: p,
        snapshot: fp.snapshot(),
        origObject: { ...obj },
        moved: false,
      };
      setDragging(true);
      return;
    }
    const room = roomAtPoint(fp, p);
    if (room) {
      setSelection({ kind: "room", id: room.id });
      drag.current = {
        kind: "room",
        id: room.id,
        startMm: p,
        snapshot: fp.snapshot(),
        moved: false,
      };
      setDragging(true);
      return;
    }
    setSelection(null);
  };

  const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = toMm(e);
    setCursor(p);
    const d = drag.current;
    if (!d) {
      if (mode === "select") {
        const next = computeHover(p);
        setHoverTarget((prev) => (sameHover(prev, next) ? prev : next));
      }
      return;
    }
    d.moved = true;
    if (d.kind === "object" && d.origObject) {
      const target = {
        x: d.origObject.xMm + (p.x - d.startMm.x),
        y: d.origObject.yMm + (p.y - d.startMm.y),
      };
      const next = snappingRef.current
        ? {
            xMm: snapMmToGrid(target.x, DEFAULT_STAGE_GRID_MM),
            yMm: snapMmToGrid(target.y, DEFAULT_STAGE_GRID_MM),
          }
        : { xMm: Math.round(target.x), yMm: Math.round(target.y) };
      applyObjects(objectsRef.current.map((o) => (o.id === d.id ? { ...o, ...next } : o)));
      return;
    }
    // Wall, vertex and room drags replay from the drag-start snapshot so the
    // delta is always measured from the original geometry.
    fp.restore(d.snapshot);
    if (d.kind === "vertex" && d.from) {
      fp.dragVertex(d.from, snapDraw(p));
    } else if (d.kind === "wall" || d.kind === "room") {
      const delta = dragDelta(d.startMm, p);
      if (d.kind === "wall") {
        fp.translateWall(d.id, delta);
      } else {
        fp.translateRoom(d.id, delta);
      }
    }
    bump();
  };

  const handleMouseUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d?.moved) {
      history.record();
      bump();
    }
    // refresh the hover affordance at the released position
    if (mode === "select" && cursor) {
      setHoverTarget(computeHover(cursor));
    }
  };

  const handleSave = () => {
    props.onSave({
      ...props.state,
      plan: {
        ...props.state.plan,
        floorplan: fromPackageFloorplan(fp, objectsRef.current),
      },
    });
  };

  const commitRoomName = () => {
    if (!selectedRoom || roomNameDraft === null) return;
    const name = roomNameDraft;
    setRoomNameDraft(null);
    if (name === (selectedRoom.data?.name ?? "")) return;
    mutate(() => fp.setRoomData(selectedRoom.id, { ...selectedRoom.data, name }));
  };

  const hint =
    mode === "drawWall" || mode === "drawSeparator"
      ? t("floorplanEditor.hintDrawWall")
      : mode === "placeSeat"
        ? t("floorplanEditor.hintPlaceSeat")
        : mode === "placeTemplate"
          ? t("floorplanEditor.hintPlaceTemplate")
          : t("floorplanEditor.hintSelect");

  // Render-time snap previews so the magnetic pull is visible while moving
  // (the event handlers apply the same helpers at event time).
  const snapCursor =
    cursor && (mode === "drawWall" || mode === "drawSeparator") ? snapDraw(cursor) : null;
  // room template ghost: HTML5 drag & drop, or click-to-place hover preview
  const ghost =
    dragGhost ??
    (mode === "placeTemplate" && pendingTemplateId && cursor
      ? { templateId: pendingTemplateId, point: snap(cursor) }
      : null);
  const ghostWalls =
    ghost && findTemplate(ghost.templateId)
      ? templateWallsAt(findTemplate(ghost.templateId)!, ghost.point)
      : [];
  const hoverVertex =
    cursor && mode === "select" && snappingUi ? vertexNear(fp, cursor, VERTEX_SNAP_MM) : null;
  const hoverWallId = mode === "select" && hoverTarget?.kind === "wall" ? hoverTarget.id : null;
  // cursor affordance: grabbing while dragging, crosshair in tool modes,
  // grab over anything draggable (wall, vertex handle, seat)
  const cursorKind = dragging
    ? "grabbing"
    : mode !== "select"
      ? "crosshair"
      : hoverTarget
        ? "grab"
        : "default";

  // Snap-grid lines over the whole visible plane (mm space, aligned to the
  // plan origin), drawn under the walls so the snapping targets are visible.
  const gridLines = useMemo(() => {
    if (!showGrid || scale <= 0) return [];
    const g = DEFAULT_STAGE_GRID_MM;
    const minX = -offsetX / scale;
    const maxX = (EDITOR_CANVAS_W - offsetX) / scale;
    const minY = -offsetY / scale;
    const maxY = (EDITOR_CANVAS_H - offsetY) / scale;
    const lines: number[][] = [];
    for (let x = Math.ceil(minX / g) * g; x <= maxX; x += g) lines.push([x, minY, x, maxY]);
    for (let y = Math.ceil(minY / g) * g; y <= maxY; y += g) lines.push([minX, y, maxX, y]);
    return lines;
  }, [showGrid, scale, offsetX, offsetY]);

  return (
    <Dialog
      title={t("floorplanEditor.title")}
      icon="staging"
      onBackdropClick={props.onClose}
      customClassNames={[styles.dialog]}
      actions={
        <>
          <Button onClick={props.onClose}>{t("floorplanEditor.cancel")}</Button>
          <Button onClick={handleSave}>{t("floorplanEditor.save")}</Button>
        </>
      }
    >
      <div className={styles.body}>
        <div className={styles.canvasColumn}>
          <div className={styles.canvasToolbar}>
            <Button
              icon="undo"
              disabled={!history.canUndo}
              onClick={() => {
                history.undo();
                bump();
              }}
            >
              {t("floorplanEditor.undo")}
            </Button>
            <Button
              icon="redo"
              disabled={!history.canRedo}
              onClick={() => {
                history.redo();
                bump();
              }}
            >
              {t("floorplanEditor.redo")}
            </Button>
            <Button
              icon="grid"
              ariaLabel={t("floorplanEditor.showGrid")}
              title={t("floorplanEditor.showGrid")}
              active={showGrid}
              onClick={() => setShowGrid((v) => !v)}
            />
          </div>
          <div
            ref={canvasBoxRef}
            className={styles.canvasBox}
            style={{ cursor: cursorKind }}
            onDragOver={(e) => {
              if (!draggingTemplateId) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragGhost({
                templateId: draggingTemplateId,
                point: snap(domToMm(e.clientX, e.clientY)),
              });
            }}
            onDragLeave={() => setDragGhost(null)}
            onDrop={(e) => {
              if (!draggingTemplateId) return;
              e.preventDefault();
              const template = findTemplate(draggingTemplateId);
              if (template) stampTemplate(template, snap(domToMm(e.clientX, e.clientY)));
              setDragGhost(null);
              setDraggingTemplateId(null);
            }}
          >
            <Stage
              width={EDITOR_CANVAS_W}
              height={EDITOR_CANVAS_H}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => {
                if (!drag.current) {
                  setHoverTarget(null);
                  setCursor(null);
                }
              }}
              onDblClick={() => {
                if (drawStart) endDrawChain();
              }}
            >
              <Layer>
                {/* infinite plane: the beige background fills the whole canvas,
                    no bounded square and no border */}
                <Rect
                  x={0}
                  y={0}
                  width={EDITOR_CANVAS_W}
                  height={EDITOR_CANVAS_H}
                  fill={STAGE_COLORS.floorFill}
                  listening={false}
                />
                <KonvaGroup x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
                  {/* snap grid over the visible plane */}
                  {gridLines.map((pts, i) => (
                    <Line
                      key={`grid-${i}`}
                      points={pts}
                      stroke={STAGE_COLORS.backgroundStroke}
                      strokeWidth={1}
                      strokeScaleEnabled={false}
                      opacity={0.35}
                      listening={false}
                    />
                  ))}
                  {/* derived rooms: floor material tint + selection outline */}
                  {rooms.map((room) => {
                    const color = floorMaterialColor(room.data?.floorMaterial);
                    const isSel = selection?.kind === "room" && selection.id === room.id;
                    return (
                      <Line
                        key={`room-${room.id}`}
                        points={room.polygon.flatMap((p) => [p.x, p.y])}
                        closed
                        fill={color ?? undefined}
                        opacity={color ? 0.35 : 1}
                        stroke={isSel ? STAGE_COLORS.current : undefined}
                        strokeWidth={isSel ? 60 : 0}
                        listening={false}
                      />
                    );
                  })}
                  {/* walls */}
                  {walls.map((w) => {
                    const role = w.data?.style?.role;
                    const isSel = selection?.kind === "wall" && selection.id === w.id;
                    const isHover = hoverWallId === w.id && !isSel;
                    const points = [w.a.x, w.a.y, w.b.x, w.b.y];
                    // hover halo: a soft accent glow under the wall body
                    const halo = isHover ? (
                      <Line
                        points={points}
                        stroke={STAGE_COLORS.current}
                        strokeWidth={w.thickness + 80}
                        opacity={0.3}
                        lineCap="round"
                        listening={false}
                      />
                    ) : null;
                    if (role === "stageFront") {
                      return (
                        <KonvaGroup key={w.id}>
                          {halo}
                          <Line
                            points={points}
                            stroke={isSel ? STAGE_COLORS.current : STAGE_COLORS.wallStroke}
                            strokeWidth={isSel ? 80 : 50}
                            listening={false}
                          />
                        </KonvaGroup>
                      );
                    }
                    if (role === "roomSeparator") {
                      return (
                        <KonvaGroup key={w.id}>
                          {halo}
                          <Line
                            points={points}
                            stroke={isSel ? STAGE_COLORS.current : STAGE_COLORS.backgroundStroke}
                            strokeWidth={isSel ? 80 : 50}
                            dash={[300, 150]}
                            lineCap="round"
                            listening={false}
                          />
                        </KonvaGroup>
                      );
                    }
                    const semantics = w.data?.semantics?.type ?? "wall";
                    return (
                      <KonvaGroup key={w.id}>
                        {halo}
                        <Line
                          points={points}
                          stroke={isSel ? STAGE_COLORS.current : STAGE_COLORS.wallStroke}
                          strokeWidth={isSel ? w.thickness + 60 : w.thickness}
                          lineCap="square"
                          listening={false}
                        />
                        {/* semantics marker at the midpoint: door = filled, window = hollow */}
                        {semantics !== "wall" && semantics !== "generic" ? (
                          <Circle
                            x={wallMidpoint(w).x}
                            y={wallMidpoint(w).y}
                            radius={120}
                            fill={semantics === "door" ? STAGE_COLORS.current : "#ffffff"}
                            stroke={STAGE_COLORS.current}
                            strokeWidth={40}
                            listening={false}
                          />
                        ) : null}
                      </KonvaGroup>
                    );
                  })}
                  {/* vertex handles of the selected wall */}
                  {selectedWall
                    ? [selectedWall.a, selectedWall.b].map((pt, i) => (
                        <Circle
                          key={`node-${i}`}
                          x={pt.x}
                          y={pt.y}
                          radius={150}
                          fill="#ffffff"
                          stroke={STAGE_COLORS.current}
                          strokeWidth={40}
                          listening={false}
                        />
                      ))
                    : null}
                  {/* seats */}
                  {objects.map((obj) => (
                    <KonvaGroup key={obj.id}>
                      <SeatShapeNodes obj={obj} />
                      {selection?.kind === "object" && selection.id === obj.id ? (
                        <Rect
                          x={obj.xMm - 60}
                          y={obj.yMm - 60}
                          width={obj.widthMm + 120}
                          height={obj.heightMm + 120}
                          stroke={STAGE_COLORS.current}
                          strokeWidth={40}
                          dash={[200, 100]}
                          listening={false}
                        />
                      ) : null}
                    </KonvaGroup>
                  ))}
                  {/* draw chain preview: rubber band to the SNAPPED point, with an
                    endpoint marker, so the magnetic pull is visible */}
                  {drawStart ? (
                    <Circle
                      x={drawStart.x}
                      y={drawStart.y}
                      radius={120}
                      fill={STAGE_COLORS.current}
                      listening={false}
                    />
                  ) : null}
                  {drawStart && snapCursor ? (
                    <>
                      <Line
                        points={[drawStart.x, drawStart.y, snapCursor.x, snapCursor.y]}
                        stroke={STAGE_COLORS.current}
                        strokeWidth={50}
                        dash={[200, 100]}
                        lineCap="round"
                        listening={false}
                      />
                      <Circle
                        x={snapCursor.x}
                        y={snapCursor.y}
                        radius={100}
                        fill={STAGE_COLORS.current}
                        listening={false}
                      />
                    </>
                  ) : null}
                  {!drawStart && snapCursor ? (
                    <Circle
                      x={snapCursor.x}
                      y={snapCursor.y}
                      radius={100}
                      fill={STAGE_COLORS.current}
                      listening={false}
                    />
                  ) : null}
                  {/* hover snap target: highlight an existing vertex within snap tolerance */}
                  {hoverVertex ? (
                    <Circle
                      x={hoverVertex.x}
                      y={hoverVertex.y}
                      radius={180}
                      stroke={STAGE_COLORS.current}
                      strokeWidth={40}
                      listening={false}
                    />
                  ) : null}
                  {/* room template ghost while dragging / click-to-placing */}
                  {ghostWalls.map((w, i) => (
                    <Line
                      key={`template-ghost-${i}`}
                      points={[w.a.x, w.a.y, w.b.x, w.b.y]}
                      stroke={STAGE_COLORS.current}
                      strokeWidth={WALL_THICKNESS_MM}
                      dash={[200, 100]}
                      opacity={0.6}
                      listening={false}
                    />
                  ))}
                </KonvaGroup>
              </Layer>
            </Stage>
          </div>
        </div>
        <aside className={styles.tools}>
          <section>
            <h3>{t("floorplanEditor.walls")}</h3>
            <div className={styles.toolRow}>
              <Button
                icon="wall"
                ariaLabel={t("floorplanEditor.drawWall")}
                title={t("floorplanEditor.drawWall")}
                active={mode === "drawWall"}
                onClick={() => {
                  setMode(mode === "drawWall" ? "select" : "drawWall");
                  setDrawStart(null);
                }}
              />
              <Button
                icon="roomSeparator"
                ariaLabel={t("floorplanEditor.roomSeparator")}
                title={t("floorplanEditor.roomSeparator")}
                active={mode === "drawSeparator"}
                onClick={() => {
                  setMode(mode === "drawSeparator" ? "select" : "drawSeparator");
                  setDrawStart(null);
                }}
              />
            </div>
            {selectedWall ? (
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button
                  onClick={() =>
                    mutate(() => {
                      fp.splitWall(selectedWall.id, wallMidpoint(selectedWall));
                    })
                  }
                >
                  {t("floorplanEditor.split")}
                </Button>
                <Button
                  onClick={() => {
                    mutate(() => fp.deleteWall(selectedWall.id));
                    setSelection(null);
                  }}
                >
                  {t("floorplanEditor.delete")}
                </Button>
              </div>
            ) : null}
            {selectedWall ? (
              <label className={styles.field}>
                <span>{t("floorplanEditor.semantics")}</span>
                <select
                  value={selectedWall.data?.semantics?.type ?? "wall"}
                  onChange={(e) => {
                    const type = e.target.value;
                    mutate(() =>
                      fp.setWallData(selectedWall.id, {
                        ...selectedWall.data,
                        semantics: { type: type as "wall" | "door" | "window" },
                      }),
                    );
                  }}
                >
                  {SEMANTICS_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`floorplanEditor.semantics_${type}`)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </section>
          {/* room template library (#330 phase 2): drag onto the canvas, or
              click then click the plan (touch-friendly fallback) */}
          <section>
            <h3>{t("floorplanEditor.templates")}</h3>
            <div className={styles.templateList}>
              {ROOM_TEMPLATES.map((tpl) => {
                const active = mode === "placeTemplate" && pendingTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    draggable
                    className={active ? styles.templateItemActive : styles.templateItem}
                    title={t(`floorplanEditor.${tpl.nameKey}`)}
                    onDragStart={(e) => {
                      setDraggingTemplateId(tpl.id);
                      setPendingTemplateId(null);
                      setMode("select");
                      e.dataTransfer.setData("text/plain", tpl.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onDragEnd={() => {
                      setDraggingTemplateId(null);
                      setDragGhost(null);
                    }}
                    onClick={() => {
                      setPendingTemplateId(active ? null : tpl.id);
                      setMode(active ? "select" : "placeTemplate");
                    }}
                  >
                    <span>{t(`floorplanEditor.${tpl.nameKey}`)}</span>
                    <span className={styles.templateDims}>
                      {tpl.widthMm / 1000} × {tpl.heightMm / 1000} m
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          {selectedRoom ? (
            <section>
              <h3>{t("floorplanEditor.rooms")}</h3>
              <label className={styles.field}>
                <span>{t("floorplanEditor.roomName")}</span>
                <input
                  type="text"
                  value={roomNameDraft ?? selectedRoom.data?.name ?? ""}
                  onChange={(e) => setRoomNameDraft(e.target.value)}
                  onBlur={commitRoomName}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitRoomName();
                  }}
                />
              </label>
              <label className={styles.field}>
                <span>{t("floorplanEditor.floorMaterial")}</span>
                <select
                  value={selectedRoom.data?.floorMaterial ?? ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    mutate(() =>
                      fp.setRoomData(selectedRoom.id, {
                        ...selectedRoom.data,
                        floorMaterial: id === "" ? undefined : id,
                      }),
                    );
                  }}
                >
                  <option value="">{t("floorplanEditor.noMaterial")}</option>
                  {FLOOR_MATERIALS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {t(`floorplanEditor.material_${m.id}`)}
                    </option>
                  ))}
                </select>
              </label>
            </section>
          ) : null}
          <section>
            <h3>{t("floorplanEditor.furniture")}</h3>
            <Button
              icon="seat"
              ariaLabel={t("floorplanEditor.seat")}
              title={t("floorplanEditor.seat")}
              active={mode === "placeSeat"}
              onClick={() => setMode(mode === "placeSeat" ? "select" : "placeSeat")}
            />
            {selectedObject ? (
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button
                  onClick={() => {
                    mutate(() =>
                      applyObjects(objectsRef.current.filter((o) => o.id !== selectedObject.id)),
                    );
                    setSelection(null);
                  }}
                >
                  {t("floorplanEditor.delete")}
                </Button>
              </div>
            ) : null}
          </section>
          <p className={styles.hint}>{hint}</p>
          <p className={snappingUi ? styles.snappingOn : styles.snappingOff}>
            {snappingUi ? t("floorplanEditor.snappingOn") : t("floorplanEditor.snappingOff")}
          </p>
        </aside>
      </div>
    </Dialog>
  );
}

export default FloorplanEditorDialog;
