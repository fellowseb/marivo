import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type Konva from "konva";
import { Circle, Group as KonvaGroup, Layer, Line, Rect, Stage, Text } from "react-konva";
import { dist, type Vec2 } from "@marivo/floorplan";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import { STAGE_COLORS } from "./blocking.config";
import { ProjectedModelNodes, seatTopDownShapes } from "./blocking-visual-render";
import {
  FLOOR_MATERIALS,
  FloorplanEditorHistory,
  floorMaterialColor,
  fromPackageFloorplan,
  makeSeatObject,
  areaAtPoint,
  toPackageFloorplan,
  vertexNear,
  wallEndpointAtLength,
  wallMidpoint,
  type EditorFloorplan,
} from "./floorplan-bridge.lib";
import {
  AREA_TEMPLATES,
  findTemplate,
  templateWallsAt,
  type AreaTemplate,
} from "./area-templates.lib";
import type { PlanObject, StageOpening, StagePlanState, StageZone } from "./stage-plan.models";
import {
  generateGridZones,
  moveZone,
  nextZoneColor,
  resolveStageFront,
  resizeZoneEdge,
  stageRectMm,
  zoneEdgeNear,
  zoneLabel,
  zoneLabelCenter,
  zoneLabelLangForLanguage,
  zoneOutlinePoints,
  pickFrontWallId,
  frontMarkerPoints,
  type ZoneEdge,
} from "./blocking-zones.lib";
import {
  DEFAULT_OPENING_WIDTH_MM,
  DEFAULT_STAGE_GRID_MM,
  WALL_THICKNESS_MM,
  contentBoundsMm,
  fitScalePxPerMm,
  makeOpening,
  openingAtPoint,
  openingSpanMm,
  openingsOf,
  resolveWallSnap,
  snapMmToGrid,
  wallDrawSegments,
  wallLengthMm,
  type SceneBoundsMm,
  type SnapWall,
} from "./stage-state.lib";
import BlockingZoomControls from "./blocking-zoom-controls.component";
import { REFRAME_VIEW, ZOOM_STEP, zoomBy, zoomedFit, type ZoomView } from "./stage-zoom.lib";
import styles from "./blocking-floorplan-editor-dialog.module.css";

/**
 * Topology-based floorplan editor (#330): walls are center-lines edited through
 * the @marivo/floorplan model, so stretching a wall reshapes the derived areas
 * and their floor materials follow. Areas can be selected, renamed, given a
 * floor material and dragged as a unit (neighbouring areas stretch). Seats are
 * placed as floorplan objects. Changes are local until "Save".
 * Snapping (grid, existing vertices, orthogonal wall/area moves) is on by
 * default; holding Alt bypasses it. Hovering a wall highlights it with a
 * halo and shows a grab cursor (grabbing while dragging, crosshair in the
 * draw/place tools).
 */

type EditMode =
  | "select"
  | "drawWall"
  | "drawSeparator"
  | "placeSeat"
  | "placeTemplate"
  | "placeOpening";
type Selection = { kind: "wall" | "area" | "object" | "opening" | "zone"; id: string } | null;
/** what the cursor hovers in select mode (drives halo + grab cursor) */
type HoverTarget = { kind: "wall" | "vertex" | "object" | "opening"; id: string } | null;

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

/**
 * Fit transform: the plan is centered in the canvas with a margin around it.
 * With `bounds` (#360), fits the content bounds instead of the plan rectangle
 * so items outside the plan dimensions stay visible (reframe).
 */
export function editorFit(dims: { width: number; height: number }, bounds?: SceneBoundsMm) {
  const b = bounds ?? { minX: 0, minY: 0, maxX: dims.width, maxY: dims.height };
  const w = Math.max(1, b.maxX - b.minX);
  const h = Math.max(1, b.maxY - b.minY);
  const scale = fitScalePxPerMm(
    { width: w, height: h },
    EDITOR_CANVAS_W - 2 * CANVAS_MARGIN_PX,
    EDITOR_CANVAS_H - 2 * CANVAS_MARGIN_PX,
  );
  return {
    scale,
    offsetX: (EDITOR_CANVAS_W - w * scale) / 2 - b.minX * scale,
    offsetY: (EDITOR_CANVAS_H - h * scale) / 2 - b.minY * scale,
  };
}

const NODE_TOL_MM = 300; // vertex handle grab tolerance
const HIT_TOL_MM = 150; // wall hit tolerance
const OPENING_SNAP_MM = 500; // wall snap distance for opening placement/drag
const VERTEX_SNAP_MM = 150; // draw/drag snapping to existing vertices

export function FloorplanEditorDialog(props: FloorplanEditorDialogProps) {
  const { t, i18n } = useTranslation("blocking");
  // Zone canvas labels follow the UI language (#352): English users see the
  // shorthand, French users see the French name.
  const zoneLang = zoneLabelLangForLanguage(i18n.language);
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

  // Openings live outside the package model too (#330): local draft + ref,
  // snapshotted by the editor history like the objects.
  const [openings, setOpeningsState] = useState<StageOpening[]>(openingsOf(props.state));
  const openingsRef = useRef(openings);
  const applyOpenings = (next: StageOpening[]) => {
    openingsRef.current = next;
    setOpeningsState(next);
  };

  // Stage zones live outside the package model too (#352): local draft + ref,
  // snapshotted by the editor history like the objects and openings.
  const [zones, setZonesState] = useState<StageZone[]>(props.state.zones ?? []);
  const zonesRef = useRef(zones);
  const applyZones = (next: StageZone[]) => {
    zonesRef.current = next;
    setZonesState(next);
  };

  const historyRef = useRef<FloorplanEditorHistory | null>(null);
  if (historyRef.current === null) {
    historyRef.current = new FloorplanEditorHistory(
      fp,
      () => objectsRef.current,
      applyObjects,
      () => openingsRef.current,
      applyOpenings,
      () => zonesRef.current,
      applyZones,
    );
  }
  const history = historyRef.current;

  const [mode, setMode] = useState<EditMode>("select");
  const [openingKind, setOpeningKind] = useState<"door" | "window">("door");
  const [selection, setSelection] = useState<Selection>(null);
  const [drawStart, setDrawStart] = useState<Vec2 | null>(null);
  const [cursor, setCursor] = useState<Vec2 | null>(null);
  const [areaNameDraft, setAreaNameDraft] = useState<string | null>(null);
  // wall length draft (#339): meters in the input, null = show the live value
  const [wallLengthDraft, setWallLengthDraft] = useState<string | null>(null);
  // inline editor opened by clicking the on-canvas length label (#339):
  // meters value being edited, null = closed
  const [labelEditValue, setLabelEditValue] = useState<string | null>(null);
  const [hoverTarget, setHoverTarget] = useState<HoverTarget>(null);
  const [dragging, setDragging] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  // area templates (#330 phase 2): click-to-place pending template, HTML5
  // drag & drop ghost { templateId, point } while dragging over the canvas
  const [pendingTemplateId, setPendingTemplateId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{ templateId: string; point: Vec2 } | null>(null);
  const [draggingTemplateId, setDraggingTemplateId] = useState<string | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    kind: "wall" | "vertex" | "area" | "object" | "opening" | "zone" | "zoneEdge";
    id: string;
    startMm: Vec2;
    from?: Vec2;
    edge?: ZoneEdge;
    snapshot: ReturnType<EditorFloorplan["snapshot"]>;
    origObject?: PlanObject;
    origOpening?: StageOpening;
    origZones?: StageZone[];
    moved: boolean;
  } | null>(null);

  // user zoom (#360): same controls as the stage viewer, bottom right of the
  // canvas. The base fit is the plan rectangle until reframe is clicked,
  // then the content bounds (frozen so wall drags never rescale mid-drag).
  const [zoomView, setZoomView] = useState<ZoomView>(REFRAME_VIEW);
  const [fitBounds, setFitBounds] = useState<SceneBoundsMm | null>(null);
  const baseFit = editorFit(dims, fitBounds ?? undefined);
  const { scale, offsetX, offsetY } = zoomedFit(
    baseFit,
    EDITOR_CANVAS_W,
    EDITOR_CANVAS_H,
    zoomView,
  );

  const walls = fp.getWalls();
  const areas = fp.getRooms();
  const selectedWall = selection?.kind === "wall" ? (fp.getWall(selection.id) ?? null) : null;
  const selectedArea =
    selection?.kind === "area" ? (areas.find((r) => r.id === selection.id) ?? null) : null;
  const selectedObject =
    selection?.kind === "object" ? (objects.find((o) => o.id === selection.id) ?? null) : null;
  const selectedOpening =
    selection?.kind === "opening" ? (openings.find((o) => o.id === selection.id) ?? null) : null;
  const selectedZone =
    selection?.kind === "zone" ? (zones.find((z) => z.id === selection.id) ?? null) : null;

  // audience edge for the zone grid template (#352), derived from the current
  // (mutable) floorplan + objects on every render; falls back to the seats,
  // then to the bottom edge, when no stageFront wall exists
  const stageFrontInfo = resolveStageFront(fromPackageFloorplan(fp, objectsRef.current), dims);
  const stageFront = stageFrontInfo.front;

  // Snapping is on by default (grid, existing vertices, orthogonal wall/area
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
   * Delta for wall/area drags: locked to the dominant axis and kept on the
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
   * Stamp a area template centered on `center` (#330 phase 2): one addWalls
   * batch (endpoints weld to existing walls), then the floor material on the
   * derived area under the drop point. A single history record via mutate.
   */
  const stampTemplate = (template: AreaTemplate, center: Vec2) => {
    mutate(() => {
      fp.addWalls(templateWallsAt(template, center));
      const area = areaAtPoint(fp, center);
      if (area) {
        if (template.floorMaterial) {
          fp.setRoomData(area.id, { ...area.data, floorMaterial: template.floorMaterial });
        }
        setSelection({ kind: "area", id: area.id });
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
      if (labelEditValue !== null) {
        if (e.key === "Escape") {
          setLabelEditValue(null);
          e.preventDefault();
        }
        return;
      }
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
          deleteWallEverywhere(selection.id);
        } else if (selection.kind === "object") {
          mutate(() => applyObjects(objectsRef.current.filter((o) => o.id !== selection.id)));
          setSelection(null);
        } else if (selection.kind === "opening") {
          mutate(() => applyOpenings(openingsRef.current.filter((o) => o.id !== selection.id)));
          setSelection(null);
        } else if (selection.kind === "zone") {
          deleteZone(selection.id);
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

  // Reset the area name and wall length drafts when the selection changes.
  useEffect(() => {
    setAreaNameDraft(null);
    setWallLengthDraft(null);
    setLabelEditValue(null);
    setFrontPickArmed(false);
  }, [selection?.kind, selection?.id]);

  // front-edge picking (#356): armed from the panel button, then the next
  // click on a boundary wall of the selected stage area sets the front edge.
  const [frontPickArmed, setFrontPickArmed] = useState(false);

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

  /** Walls that can host an opening: structural walls, not floor markings. */
  const openingHostWalls = (): SnapWall[] =>
    fp.getWalls().filter((w) => {
      const role = w.data?.style?.role;
      return role !== "stageFront" && role !== "separator" && w.data?.semantics?.type !== "curtain";
    });

  /** Delete a wall and the openings it hosted (#330). */
  const deleteWallEverywhere = (id: string) => {
    mutate(() => {
      fp.deleteWall(id);
      applyOpenings(openingsRef.current.filter((o) => o.wallId !== id));
    });
    setSelection(null);
  };

  /**
   * Reassign the openings of a split wall to the half that contains their
   * center (#330): the offset is re-measured from the new wall's start.
   */
  const reassignOpeningsAfterSplit = (
    oldWall: { id: string; a: Vec2; b: Vec2 },
    halves: [{ id: string; a: Vec2; b: Vec2 }, { id: string; a: Vec2; b: Vec2 }],
  ) => {
    const owned = openingsRef.current.filter((o) => o.wallId === oldWall.id);
    if (owned.length === 0) return;
    const len = wallLengthMm(oldWall);
    if (len < 1e-9) return;
    const d = { x: (oldWall.b.x - oldWall.a.x) / len, y: (oldWall.b.y - oldWall.a.y) / len };
    applyOpenings(
      openingsRef.current.map((o) => {
        if (o.wallId !== oldWall.id) return o;
        const center = { x: oldWall.a.x + d.x * o.offsetMm, y: oldWall.a.y + d.y * o.offsetMm };
        for (const h of halves) {
          const hLen = wallLengthMm(h);
          if (hLen < 1e-9) continue;
          const hd = { x: (h.b.x - h.a.x) / hLen, y: (h.b.y - h.a.y) / hLen };
          const along = (center.x - h.a.x) * hd.x + (center.y - h.a.y) * hd.y;
          if (along >= -1 && along <= hLen + 1) {
            return { ...o, wallId: h.id, offsetMm: Math.round(Math.min(Math.max(along, 0), hLen)) };
          }
        }
        return o;
      }),
    );
  };

  /** What the cursor hovers in select mode: vertex handle, opening, wall body or seat. */
  const computeHover = (p: Vec2): HoverTarget => {
    if (selectedWall) {
      const vertex = [selectedWall.a, selectedWall.b].find((pt) => dist(pt, p) <= NODE_TOL_MM);
      if (vertex) return { kind: "vertex", id: selectedWall.id };
    }
    const opening = openingAtPoint(fp.getWalls(), openingsRef.current, p, HIT_TOL_MM + 100);
    if (opening) return { kind: "opening", id: opening.id };
    const wall = fp.wallAt(p, HIT_TOL_MM);
    if (wall) return { kind: "wall", id: wall.id };
    const obj = objectAt(p);
    if (obj) return { kind: "object", id: obj.id };
    return null;
  };

  const sameHover = (a: HoverTarget, b: HoverTarget): boolean =>
    a === b || (a !== null && b !== null && a.kind === b.kind && a.id === b.id);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const targetName =
      typeof (e.target as Konva.Node).name === "function" ? (e.target as Konva.Node).name() : "";
    if (targetName === "wallLengthLabel") return; // opened via the label's onClick
    if (labelEditValue !== null) setLabelEditValue(null);
    const raw = toMm(e);
    if (mode === "drawWall" || mode === "drawSeparator") {
      const p = snapDraw(raw);
      if (!drawStart) {
        setDrawStart(p);
        return;
      }
      if (dist(drawStart, p) > 1) {
        const role = mode === "drawSeparator" ? "separator" : undefined;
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
    if (mode === "placeOpening") {
      const snap = resolveWallSnap(
        openingHostWalls(),
        raw,
        DEFAULT_OPENING_WIDTH_MM[openingKind],
        OPENING_SNAP_MM,
      );
      if (snap) {
        const opening = makeOpening(openingKind, snap.wallId, snap.offsetMm);
        mutate(() => applyOpenings([...openingsRef.current, opening]));
        setSelection({ kind: "opening", id: opening.id });
      }
      return;
    }
    if (mode === "placeTemplate" && pendingTemplateId) {
      const template = findTemplate(pendingTemplateId);
      if (template) stampTemplate(template, snap(raw));
      setPendingTemplateId(null);
      setMode("select");
      return;
    }
    // armed front-edge picking (#356): the next click either sets the front
    // edge (boundary wall of the selected stage area) or cancels the picking;
    // normal selection is not performed for that click.
    if (frontPickArmed && mode === "select") {
      const wall = fp.wallAt(raw, HIT_TOL_MM);
      if (wall && selectedArea?.data?.isStage && selectedArea.wallIds.includes(wall.id)) {
        if (selectedArea.data.frontWallId !== wall.id) {
          mutate(() =>
            fp.setRoomData(selectedArea.id, {
              ...selectedArea.data,
              frontWallId: wall.id,
            }),
          );
        }
        setSelection({ kind: "area", id: selectedArea.id });
      }
      setFrontPickArmed(false);
      return;
    }

    // select mode: vertex handle of the selected wall first, then wall body,
    // then seat object, then area, then deselect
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
    if (selectedZone) {
      const edge = zoneEdgeNear(selectedZone, p, NODE_TOL_MM);
      if (edge) {
        drag.current = {
          kind: "zoneEdge",
          id: selectedZone.id,
          edge,
          startMm: p,
          snapshot: fp.snapshot(),
          origZones: snapshotZones(),
          moved: false,
        };
        setDragging(true);
        return;
      }
    }
    const hitOpening = openingAtPoint(fp.getWalls(), openingsRef.current, p, HIT_TOL_MM + 100);
    if (hitOpening) {
      setSelection({ kind: "opening", id: hitOpening.id });
      drag.current = {
        kind: "opening",
        id: hitOpening.id,
        startMm: p,
        snapshot: fp.snapshot(),
        origOpening: { ...hitOpening },
        moved: false,
      };
      setDragging(true);
      return;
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
    const area = areaAtPoint(fp, p);
    if (area) {
      setSelection({ kind: "area", id: area.id });
      drag.current = {
        kind: "area",
        id: area.id,
        startMm: p,
        snapshot: fp.snapshot(),
        moved: false,
      };
      setDragging(true);
      return;
    }
    const hitZone = [...zonesRef.current]
      .reverse()
      .find(
        (z) =>
          p.x >= z.rect.xMm &&
          p.x < z.rect.xMm + z.rect.widthMm &&
          p.y >= z.rect.yMm &&
          p.y < z.rect.yMm + z.rect.heightMm,
      );
    if (hitZone) {
      setSelection({ kind: "zone", id: hitZone.id });
      // named zones move by body drag; grid cells are reshaped via their edge
      // handles only (hybrid linked edges, #352 decision)
      if (hitZone.kind !== "grid") {
        drag.current = {
          kind: "zone",
          id: hitZone.id,
          startMm: p,
          snapshot: fp.snapshot(),
          origZones: snapshotZones(),
          moved: false,
        };
        setDragging(true);
      }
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
    if (d.kind === "opening" && d.origOpening) {
      // drag along the walls: the globally nearest wall wins, so the opening
      // hops across connected walls at corners (#330)
      const snap = resolveWallSnap(openingHostWalls(), p, d.origOpening.widthMm, OPENING_SNAP_MM);
      if (snap) {
        applyOpenings(
          openingsRef.current.map((o) =>
            o.id === d.id ? { ...o, wallId: snap.wallId, offsetMm: snap.offsetMm } : o,
          ),
        );
      }
      return;
    }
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
    if (d.kind === "zone" && d.origZones) {
      const dx = p.x - d.startMm.x;
      const dy = p.y - d.startMm.y;
      applyZones(
        snappingRef.current
          ? moveZone(
              d.origZones,
              d.id,
              snapMmToGrid(dx, DEFAULT_STAGE_GRID_MM),
              snapMmToGrid(dy, DEFAULT_STAGE_GRID_MM),
            )
          : moveZone(d.origZones, d.id, dx, dy),
      );
      return;
    }
    if (d.kind === "zoneEdge" && d.origZones && d.edge) {
      const raw = d.edge === "left" || d.edge === "right" ? p.x : p.y;
      const position = snappingRef.current ? snapMmToGrid(raw, DEFAULT_STAGE_GRID_MM) : raw;
      applyZones(resizeZoneEdge(d.origZones, d.id, d.edge, position));
      return;
    }
    // Wall, vertex and area drags replay from the drag-start snapshot so the
    // delta is always measured from the original geometry.
    fp.restore(d.snapshot);
    if (d.kind === "vertex" && d.from) {
      fp.dragVertex(d.from, snapDraw(p));
    } else if (d.kind === "wall" || d.kind === "area") {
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

  /** deep copy of the zones draft, for drag replays (#352) */
  const snapshotZones = () =>
    zonesRef.current.map((z) => ({
      ...z,
      rect: { ...z.rect },
      points: z.points?.map((p) => ({ ...p })),
    }));

  /** replace the grid cells with a fresh 9-grid template (#352) */
  const generateZoneTemplate = () => {
    mutate(() => {
      const kept = zonesRef.current.filter((z) => z.kind !== "grid");
      // #356: clip the grid cells to the stage area outline so the whole
      // area is covered and nothing paints outside it
      const stageArea = stageFrontInfo.areaId
        ? areas.find((a) => a.id === stageFrontInfo.areaId)
        : undefined;
      const front =
        stageArea && stageArea.polygon.length >= 3
          ? { ...stageFront, clipPolygon: stageArea.polygon }
          : stageFront;
      applyZones([...kept, ...generateGridZones(dims, front)]);
    });
  };

  /** add a custom zone centered on the stage (#352) */
  const addZone = () => {
    const stage = stageFront
      ? stageRectMm(dims, stageFront)
      : { xMm: 0, yMm: 0, widthMm: dims.width, heightMm: dims.height };
    const widthMm = Math.max(500, Math.round(stage.widthMm / 4));
    const heightMm = Math.max(500, Math.round(stage.heightMm / 4));
    const zone: StageZone = {
      id: `zone-${crypto.randomUUID()}`,
      name: t("floorplanEditor.newZone"),
      kind: "custom",
      color: nextZoneColor(zonesRef.current),
      rect: {
        xMm: stage.xMm + Math.round((stage.widthMm - widthMm) / 2),
        yMm: stage.yMm + Math.round((stage.heightMm - heightMm) / 2),
        widthMm,
        heightMm,
      },
    };
    mutate(() => applyZones([...zonesRef.current, zone]));
    setSelection({ kind: "zone", id: zone.id });
  };

  /** pre-fill a functional zone from the selected area's bounding box (#352) */
  const zoneFromArea = () => {
    if (!selectedArea || selectedArea.polygon.length === 0) return;
    const xs = selectedArea.polygon.map((p) => p.x);
    const ys = selectedArea.polygon.map((p) => p.y);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const zone: StageZone = {
      id: `zone-${crypto.randomUUID()}`,
      name: selectedArea.data?.name ?? t("floorplanEditor.newZone"),
      kind: "functional",
      color: nextZoneColor(zonesRef.current),
      rect: {
        xMm: Math.round(x0),
        yMm: Math.round(y0),
        widthMm: Math.max(1, Math.round(x1 - x0)),
        heightMm: Math.max(1, Math.round(y1 - y0)),
      },
    };
    mutate(() => applyZones([...zonesRef.current, zone]));
    setSelection({ kind: "zone", id: zone.id });
  };

  const commitZoneName = (id: string, name: string) => {
    const zone = zonesRef.current.find((z) => z.id === id);
    const trimmed = name.trim();
    if (!zone || !trimmed || trimmed === zone.name) return;
    mutate(() =>
      applyZones(zonesRef.current.map((z) => (z.id === id ? { ...z, name: trimmed } : z))),
    );
  };

  const commitZoneShorthand = (id: string, shorthand: string) => {
    const zone = zonesRef.current.find((z) => z.id === id);
    const trimmed = shorthand.trim();
    if (!zone || trimmed === (zone.shorthand ?? "")) return;
    mutate(() =>
      applyZones(
        zonesRef.current.map((z) =>
          z.id === id ? { ...z, shorthand: trimmed === "" ? undefined : trimmed } : z,
        ),
      ),
    );
  };

  const commitZoneFrName = (id: string, frName: string) => {
    const zone = zonesRef.current.find((z) => z.id === id);
    const trimmed = frName.trim();
    if (!zone || trimmed === (zone.frName ?? "")) return;
    mutate(() =>
      applyZones(
        zonesRef.current.map((z) =>
          z.id === id ? { ...z, frName: trimmed === "" ? undefined : trimmed } : z,
        ),
      ),
    );
  };

  const deleteZone = (id: string) => {
    mutate(() => applyZones(zonesRef.current.filter((z) => z.id !== id)));
    if (selection?.kind === "zone" && selection.id === id) setSelection(null);
  };

  /** remove every zone (grid cells + named zones) (#352) */
  const clearZones = () => {
    if (zonesRef.current.length === 0) return;
    mutate(() => applyZones([]));
    if (selection?.kind === "zone") setSelection(null);
  };

  /** wall types editable per wall from the panel (#356) */
  type WallType = "wall" | "curtain" | "separator";

  const wallTypeOf = (w: typeof selectedWall): WallType => {
    if (!w) return "wall";
    if (w.data?.style?.role === "separator") return "separator";
    if (w.data?.semantics?.type === "curtain") return "curtain";
    return "wall";
  };

  const setWallType = (type: WallType) => {
    if (!selectedWall || wallTypeOf(selectedWall) === type) return;
    mutate(() => {
      const data = selectedWall.data ?? {};
      const style = { ...data.style };
      if (type === "separator") {
        style.role = "separator";
        fp.setWallData(selectedWall.id, {
          ...data,
          semantics: { type: "generic" },
          style,
        });
      } else {
        if (style.role === "separator") delete style.role;
        fp.setWallData(selectedWall.id, {
          ...data,
          semantics: type === "curtain" ? { type: "curtain" } : { type: "wall" },
          style,
        });
      }
    });
  };

  /**
   * Designate (or undesignate) the selected wall as the stage front line the
   * zone grid anchors to (#352). The designation is exclusive: setting it on
   * one wall clears it from any other.
   */
  /**
   * Flag (or unflag) the selected area as the stage (#356). Flagging auto-
   * picks the front edge (boundary wall nearest the seats) when none is set.
   */
  const toggleStageArea = () => {
    if (!selectedArea) return;
    const isStage = !selectedArea.data?.isStage;
    mutate(() => {
      if (isStage) {
        const frontWallId =
          selectedArea.data?.frontWallId ??
          pickFrontWallId(selectedArea.wallIds, fp.getWalls(), objectsRef.current);
        fp.setRoomData(selectedArea.id, {
          ...selectedArea.data,
          isStage: true,
          frontWallId: frontWallId ?? undefined,
        });
      } else {
        const data = { ...selectedArea.data };
        delete data.isStage;
        delete data.frontWallId;
        fp.setRoomData(selectedArea.id, data);
        setFrontPickArmed(false);
      }
    });
  };

  const handleSave = () => {
    const wallIds = new Set(fp.getWalls().map((w) => w.id));
    const kept = openingsRef.current.filter((o) => wallIds.has(o.wallId));
    props.onSave({
      ...props.state,
      plan: {
        ...props.state.plan,
        floorplan: fromPackageFloorplan(fp, objectsRef.current),
      },
      openings: kept.length > 0 ? kept : undefined,
      zones: zonesRef.current.length > 0 ? zonesRef.current : undefined,
    });
  };

  /**
   * Apply the wall length input (#339): stretch/shrink the selected wall
   * along its current direction, keeping endpoint `a` fixed and moving `b`
   * (shared vertices stay welded, like an endpoint drag).
   */
  const commitWallLength = () => {
    if (!selectedWall || wallLengthDraft === null) return;
    const meters = parseFloat(wallLengthDraft);
    setWallLengthDraft(null);
    if (!Number.isFinite(meters)) return;
    const mm = Math.min(100000, Math.max(100, Math.round(meters * 1000)));
    if (mm === Math.round(wallLengthMm(selectedWall))) return;
    const wall = selectedWall;
    mutate(() => {
      fp.dragVertex(wall.b, wallEndpointAtLength(wall, mm));
    });
  };

  /**
   * Apply the inline label editor (#339): the named screen side of the wall
   * moves, the opposite end stays fixed ("Apply right" moves the right end,
   * etc.). Vertical walls use top/bottom instead of left/right.
   */
  const applyLabelLength = (side: "right" | "left" | "top" | "bottom") => {
    if (!selectedWall || labelEditValue === null) return;
    const meters = parseFloat(labelEditValue);
    setLabelEditValue(null);
    if (!Number.isFinite(meters)) return;
    const mm = Math.min(100000, Math.max(100, Math.round(meters * 1000)));
    const wall = selectedWall;
    if (mm === Math.round(wallLengthMm(wall))) return;
    let moving: Vec2;
    let fixed: Vec2;
    if (side === "right" || side === "left") {
      const aIsRight = wall.a.x >= wall.b.x;
      const right = aIsRight ? wall.a : wall.b;
      const left = aIsRight ? wall.b : wall.a;
      moving = side === "right" ? right : left;
      fixed = side === "right" ? left : right;
    } else {
      const aIsBottom = wall.a.y >= wall.b.y;
      const bottom = aIsBottom ? wall.a : wall.b;
      const top = aIsBottom ? wall.b : wall.a;
      moving = side === "bottom" ? bottom : top;
      fixed = side === "bottom" ? top : bottom;
    }
    const dx = moving.x - fixed.x;
    const dy = moving.y - fixed.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return;
    const target = {
      x: Math.round(fixed.x + (dx / len) * mm),
      y: Math.round(fixed.y + (dy / len) * mm),
    };
    mutate(() => {
      fp.dragVertex(moving, target);
    });
  };

  const commitAreaName = () => {
    if (!selectedArea || areaNameDraft === null) return;
    const name = areaNameDraft;
    setAreaNameDraft(null);
    if (name === (selectedArea.data?.name ?? "")) return;
    mutate(() => fp.setRoomData(selectedArea.id, { ...selectedArea.data, name }));
  };

  const hint =
    mode === "drawWall" || mode === "drawSeparator"
      ? t("floorplanEditor.hintDrawWall")
      : mode === "placeSeat"
        ? t("floorplanEditor.hintPlaceSeat")
        : mode === "placeOpening"
          ? t("floorplanEditor.hintPlaceOpening")
          : mode === "placeTemplate"
            ? t("floorplanEditor.hintPlaceTemplate")
            : t("floorplanEditor.hintSelect");

  // Render-time snap previews so the magnetic pull is visible while moving
  // (the event handlers apply the same helpers at event time).
  const snapCursor =
    cursor && (mode === "drawWall" || mode === "drawSeparator") ? snapDraw(cursor) : null;
  // area template ghost: HTML5 drag & drop, or click-to-place hover preview
  const ghost =
    dragGhost ??
    (mode === "placeTemplate" && pendingTemplateId && cursor
      ? { templateId: pendingTemplateId, point: snap(cursor) }
      : null);
  const ghostWalls =
    ghost && findTemplate(ghost.templateId)
      ? templateWallsAt(findTemplate(ghost.templateId)!, ghost.point)
      : [];
  // opening placement ghost (#330): the span snapped on the nearest host wall
  const openingGhostSpan = (() => {
    if (mode !== "placeOpening" || !cursor) return null;
    const snap = resolveWallSnap(
      openingHostWalls(),
      cursor,
      DEFAULT_OPENING_WIDTH_MM[openingKind],
      OPENING_SNAP_MM,
    );
    if (!snap) return null;
    const wall = walls.find((w) => w.id === snap.wallId);
    if (!wall) return null;
    const len = wallLengthMm(wall);
    if (len < 1e-9) return null;
    const d = { x: (wall.b.x - wall.a.x) / len, y: (wall.b.y - wall.a.y) / len };
    const n = { x: -d.y, y: d.x };
    const half = DEFAULT_OPENING_WIDTH_MM[openingKind] / 2;
    const at = (s: number) => ({ x: wall.a.x + d.x * s, y: wall.a.y + d.y * s });
    const a = at(snap.offsetMm - half);
    const b = at(snap.offsetMm + half);
    const tick = wall.thickness / 2 + 150;
    return {
      a,
      b,
      n,
      tick,
      thickness: wall.thickness,
    };
  })();
  // length label of the selected wall (#339): live while dragging endpoints.
  // The label follows the wall orientation (rotated around its center, offset
  // to the left of the a→b direction) and is flipped 180° when the wall points
  // left so the text never reads upside down.
  const selectedWallLabel = selectedWall
    ? (() => {
        const mid = wallMidpoint(selectedWall);
        const len = wallLengthMm(selectedWall);
        const dx = selectedWall.b.x - selectedWall.a.x;
        const dy = selectedWall.b.y - selectedWall.a.y;
        const nx = len > 1e-9 ? -dy / len : 0;
        const ny = len > 1e-9 ? dx / len : 0;
        const off = selectedWall.thickness / 2 + 300;
        let angle = len > 1e-9 ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;
        // normalize to (-90, 90]: vertical walls always get +90 so the label
        // faces right (letter tops toward +x), whatever the a→b direction
        if (angle > 90) angle -= 180;
        else if (angle <= -90) angle += 180;
        return {
          x: mid.x + nx * off,
          y: mid.y + ny * off,
          angle,
          text: `${(len / 1000).toFixed(2)} m`,
        };
      })()
    : null;
  // inline label editor position in stage px (#339): the Stage is centered in
  // the canvas box, so the overlay uses calc(50% - W/2 + px)
  const labelEditPx =
    selectedWallLabel && labelEditValue !== null
      ? {
          x: offsetX + selectedWallLabel.x * scale,
          y: offsetY + selectedWallLabel.y * scale,
        }
      : null;
  // vertical walls get top/bottom apply buttons, others left/right (#339)
  const labelEditVertical =
    selectedWall !== null &&
    Math.abs(selectedWall.b.y - selectedWall.a.y) > Math.abs(selectedWall.b.x - selectedWall.a.x);
  // opening markers (#330): jamb ticks at both span ends; windows keep a thin
  // center line; the selected/hovered opening gets an accent span line
  const openingMarkers = openings.flatMap((o) => {
    const wall = walls.find((w) => w.id === o.wallId);
    if (!wall) return [];
    const len = wallLengthMm(wall);
    if (len < 1e-9) return [];
    const d = { x: (wall.b.x - wall.a.x) / len, y: (wall.b.y - wall.a.y) / len };
    const n = { x: -d.y, y: d.x };
    const { startMm, endMm } = openingSpanMm(wall, o);
    const at = (s: number) => ({ x: wall.a.x + d.x * s, y: wall.a.y + d.y * s });
    const isSel = selection?.kind === "opening" && selection.id === o.id;
    const isHover = hoverTarget?.kind === "opening" && hoverTarget.id === o.id;
    return [
      {
        o,
        a: at(startMm),
        b: at(endMm),
        n,
        tick: wall.thickness / 2 + 150,
        accent: isSel || isHover,
        isSel,
      },
    ];
  });
  const hoverVertex =
    cursor && mode === "select" && snappingUi ? vertexNear(fp, cursor, VERTEX_SNAP_MM) : null;
  // seat placement ghost (#330): the armchair follows the snapped cursor
  const seatGhost = mode === "placeSeat" && cursor ? snap(cursor) : null;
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
                <KonvaGroup name="world" x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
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
                  {/* derived areas: floor material tint + selection outline */}
                  {areas.map((area) => {
                    const color = floorMaterialColor(area.data?.floorMaterial);
                    const isSel = selection?.kind === "area" && selection.id === area.id;
                    return (
                      <Line
                        key={`area-${area.id}`}
                        points={area.polygon.flatMap((p) => [p.x, p.y])}
                        closed
                        fill={color ?? undefined}
                        opacity={color ? 0.35 : 1}
                        stroke={isSel ? STAGE_COLORS.current : undefined}
                        strokeWidth={isSel ? 60 : 0}
                        listening={false}
                      />
                    );
                  })}
                  {/* stage zones (#352): translucent overlays under the walls */}
                  {zones.map((z) => {
                    const isSel = selection?.kind === "zone" && selection.id === z.id;
                    const r = z.rect;
                    const outline = zoneOutlinePoints(z);
                    // label anchored on the painted outline's centroid (#356)
                    const c = zoneLabelCenter(z);
                    const color = z.color ?? STAGE_COLORS.current;
                    return (
                      <KonvaGroup key={`zone-${z.id}`}>
                        {outline ? (
                          <Line
                            points={outline}
                            closed
                            fill={color}
                            opacity={isSel ? 0.3 : 0.18}
                            stroke={color}
                            strokeWidth={isSel ? 40 : 20}
                            dash={[120, 80]}
                            listening={false}
                          />
                        ) : (
                          <Rect
                            x={r.xMm}
                            y={r.yMm}
                            width={r.widthMm}
                            height={r.heightMm}
                            fill={color}
                            opacity={isSel ? 0.3 : 0.18}
                            stroke={color}
                            strokeWidth={isSel ? 40 : 20}
                            dash={[120, 80]}
                            listening={false}
                          />
                        )}
                        <Text
                          x={c.xMm - r.widthMm / 2}
                          y={c.yMm - r.heightMm / 2}
                          width={r.widthMm}
                          height={r.heightMm}
                          align="center"
                          verticalAlign="middle"
                          text={zoneLabel(z, zoneLang)}
                          fontSize={180}
                          fill={STAGE_COLORS.current}
                          listening={false}
                        />
                        {isSel && !outline
                          ? (["left", "right", "top", "bottom"] as ZoneEdge[]).map((edge) => {
                              const hx =
                                edge === "left"
                                  ? r.xMm
                                  : edge === "right"
                                    ? r.xMm + r.widthMm
                                    : r.xMm + r.widthMm / 2;
                              const hy =
                                edge === "top"
                                  ? r.yMm
                                  : edge === "bottom"
                                    ? r.yMm + r.heightMm
                                    : r.yMm + r.heightMm / 2;
                              return (
                                <Rect
                                  key={edge}
                                  x={hx - 60}
                                  y={hy - 60}
                                  width={120}
                                  height={120}
                                  fill="#ffffff"
                                  stroke={STAGE_COLORS.current}
                                  strokeWidth={30}
                                  listening={false}
                                />
                              );
                            })
                          : null}
                      </KonvaGroup>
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
                    if (role === "separator") {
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
                    if (w.data?.semantics?.type === "curtain") {
                      // curtain (#356): soft delimitation, velvet red dashes
                      return (
                        <KonvaGroup key={w.id}>
                          {halo}
                          <Line
                            points={points}
                            stroke={isSel ? STAGE_COLORS.current : STAGE_COLORS.curtain}
                            strokeWidth={isSel ? 80 : 50}
                            dash={[300, 150]}
                            lineCap="round"
                            listening={false}
                          />
                        </KonvaGroup>
                      );
                    }
                    const own = openings.filter((o) => o.wallId === w.id);
                    if (own.length > 0) {
                      // openings (#330): stroke only the solid segments; the
                      // opening spans are drawn by the markers below
                      return (
                        <KonvaGroup key={w.id}>
                          {halo}
                          {wallDrawSegments(w, own, w.thickness / 2).map((seg, i) =>
                            seg.kind === "solid" ? (
                              <Line
                                key={i}
                                points={[seg.a.x, seg.a.y, seg.b.x, seg.b.y]}
                                stroke={isSel ? STAGE_COLORS.current : STAGE_COLORS.wallStroke}
                                strokeWidth={isSel ? w.thickness + 60 : w.thickness}
                                lineCap="square"
                                listening={false}
                              />
                            ) : null,
                          )}
                        </KonvaGroup>
                      );
                    }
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
                      </KonvaGroup>
                    );
                  })}
                  {/* stage areas (#356): purple dashed outline above the walls,
                      plus the front-edge triangle marker */}
                  {areas
                    .filter((a) => a.data?.isStage)
                    .map((area) => {
                      const frontWall = area.data?.frontWallId
                        ? walls.find((w) => w.id === area.data?.frontWallId)
                        : undefined;
                      const marker = frontWall ? frontMarkerPoints(area.polygon, frontWall) : null;
                      return (
                        <KonvaGroup key={`stage-${area.id}`}>
                          <Line
                            name="stageAreaOutline"
                            points={area.polygon.flatMap((pt) => [pt.x, pt.y])}
                            closed
                            stroke={STAGE_COLORS.stageArea}
                            strokeWidth={60}
                            dash={[200, 120]}
                            listening={false}
                          />
                          {marker ? (
                            <Line
                              name="stageAreaMarker"
                              points={marker}
                              closed
                              fill={STAGE_COLORS.stageArea}
                              listening={false}
                            />
                          ) : null}
                        </KonvaGroup>
                      );
                    })}
                  {/* opening markers (#330) */}
                  {openingMarkers.map(({ o, a, b, n, tick, accent, isSel }) => (
                    <KonvaGroup key={o.id}>
                      <Line
                        points={[
                          a.x - n.x * tick,
                          a.y - n.y * tick,
                          a.x + n.x * tick,
                          a.y + n.y * tick,
                        ]}
                        stroke={accent ? STAGE_COLORS.current : STAGE_COLORS.backgroundStroke}
                        strokeWidth={40}
                        listening={false}
                      />
                      <Line
                        points={[
                          b.x - n.x * tick,
                          b.y - n.y * tick,
                          b.x + n.x * tick,
                          b.y + n.y * tick,
                        ]}
                        stroke={accent ? STAGE_COLORS.current : STAGE_COLORS.backgroundStroke}
                        strokeWidth={40}
                        listening={false}
                      />
                      {o.kind === "window" || accent ? (
                        <Line
                          points={[a.x, a.y, b.x, b.y]}
                          stroke={accent ? STAGE_COLORS.current : STAGE_COLORS.backgroundStroke}
                          strokeWidth={isSel ? 60 : 30}
                          dash={o.kind === "door" ? [150, 100] : undefined}
                          listening={false}
                        />
                      ) : null}
                    </KonvaGroup>
                  ))}
                  {/* length label of the selected wall (#339): click to edit
                      inline (hidden while the HTML editor is open) */}
                  {selectedWallLabel && labelEditValue === null ? (
                    <Text
                      name="wallLengthLabel"
                      x={selectedWallLabel.x}
                      y={selectedWallLabel.y}
                      offsetX={1000}
                      offsetY={110}
                      width={2000}
                      align="center"
                      rotation={selectedWallLabel.angle}
                      text={selectedWallLabel.text}
                      fontSize={220}
                      fill={STAGE_COLORS.current}
                      onClick={() =>
                        selectedWall &&
                        setLabelEditValue((wallLengthMm(selectedWall) / 1000).toFixed(2))
                      }
                      onTap={() =>
                        selectedWall &&
                        setLabelEditValue((wallLengthMm(selectedWall) / 1000).toFixed(2))
                      }
                      onMouseEnter={(e) => {
                        const container = e.target.getStage()?.container();
                        if (container) container.style.cursor = "pointer";
                      }}
                      onMouseLeave={(e) => {
                        const container = e.target.getStage()?.container();
                        if (container) container.style.cursor = "";
                      }}
                    />
                  ) : null}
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
                  {/* seats: top-down projection of the armchair model (#339) */}
                  {objects.map((obj) => (
                    <KonvaGroup key={obj.id}>
                      <ProjectedModelNodes shapes={seatTopDownShapes(obj)} />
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
                  {/* area template ghost while dragging / click-to-placing */}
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
                  {/* seat placement ghost (#330) */}
                  {seatGhost ? (
                    <KonvaGroup opacity={0.5} listening={false}>
                      <ProjectedModelNodes
                        shapes={seatTopDownShapes(makeSeatObject("seat-ghost", seatGhost))}
                      />
                    </KonvaGroup>
                  ) : null}
                  {/* opening placement ghost (#330): colinear with the host
                      wall and only shown while snapped on one — a bright halo
                      band + dashed span + jamb ticks, so it reads on the
                      black wall (the brand petrol would be invisible there) */}
                  {openingGhostSpan ? (
                    <KonvaGroup listening={false}>
                      <Line
                        points={[
                          openingGhostSpan.a.x,
                          openingGhostSpan.a.y,
                          openingGhostSpan.b.x,
                          openingGhostSpan.b.y,
                        ]}
                        stroke={STAGE_COLORS.placementGhost}
                        strokeWidth={openingGhostSpan.thickness + 240}
                        opacity={0.25}
                        lineCap="butt"
                      />
                      <Line
                        points={[
                          openingGhostSpan.a.x,
                          openingGhostSpan.a.y,
                          openingGhostSpan.b.x,
                          openingGhostSpan.b.y,
                        ]}
                        stroke={STAGE_COLORS.placementGhost}
                        strokeWidth={openingGhostSpan.thickness}
                        dash={[200, 120]}
                        opacity={0.95}
                        lineCap="butt"
                      />
                      {[openingGhostSpan.a, openingGhostSpan.b].map((pt, i) => (
                        <Line
                          key={i}
                          points={[
                            pt.x - openingGhostSpan.n.x * openingGhostSpan.tick,
                            pt.y - openingGhostSpan.n.y * openingGhostSpan.tick,
                            pt.x + openingGhostSpan.n.x * openingGhostSpan.tick,
                            pt.y + openingGhostSpan.n.y * openingGhostSpan.tick,
                          ]}
                          stroke={STAGE_COLORS.placementGhost}
                          strokeWidth={40}
                        />
                      ))}
                      {openingKind === "window" ? (
                        <Line
                          points={[
                            openingGhostSpan.a.x,
                            openingGhostSpan.a.y,
                            openingGhostSpan.b.x,
                            openingGhostSpan.b.y,
                          ]}
                          stroke={STAGE_COLORS.placementGhost}
                          strokeWidth={20}
                        />
                      ) : null}
                    </KonvaGroup>
                  ) : null}
                </KonvaGroup>
              </Layer>
            </Stage>
            {/* zoom controls (#360): overlaid on the centered stage area,
                bottom right; pointer-events pass through except the buttons */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: EDITOR_CANVAS_W,
                height: EDITOR_CANVAS_H,
                transform: "translate(-50%, -50%)",
                pointerEvents: "none",
                zIndex: 40,
              }}
            >
              <div style={{ position: "absolute", right: 0, bottom: 0, pointerEvents: "auto" }}>
                <BlockingZoomControls
                  onZoomIn={() => setZoomView((v) => zoomBy(v, ZOOM_STEP))}
                  onZoomOut={() => setZoomView((v) => zoomBy(v, 1 / ZOOM_STEP))}
                  onReframe={() => {
                    // fit the content bounds so every item (walls, objects,
                    // elements) is visible; frozen until the next reframe so
                    // drags never rescale mid-drag (#360)
                    setFitBounds(
                      contentBoundsMm(dims, fp.getWalls(), objects, props.state.elements),
                    );
                    setZoomView(REFRAME_VIEW);
                  }}
                />
              </div>
            </div>
            {/* inline wall-length editor (#339): opened by clicking the
                on-canvas label; positioned over it via the centering calc */}
            {labelEditPx && selectedWall ? (
              <div
                className={styles.labelEditor}
                data-testid="wall-length-editor"
                style={{
                  left: `calc(50% - ${EDITOR_CANVAS_W / 2}px + ${labelEditPx.x}px)`,
                  top: `calc(50% - ${EDITOR_CANVAS_H / 2}px + ${labelEditPx.y}px)`,
                }}
              >
                <input
                  autoFocus
                  type="number"
                  min={0.1}
                  max={100}
                  step={0.01}
                  aria-label={t("floorplanEditor.wallLength")}
                  value={labelEditValue ?? ""}
                  onChange={(e) => setLabelEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      applyLabelLength(labelEditVertical ? "bottom" : "right");
                    }
                  }}
                />
                {labelEditVertical ? (
                  <>
                    <Button size="small" onClick={() => applyLabelLength("top")}>
                      {t("floorplanEditor.applyTop")}
                    </Button>
                    <Button size="small" onClick={() => applyLabelLength("bottom")}>
                      {t("floorplanEditor.applyBottom")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="small" onClick={() => applyLabelLength("left")}>
                      {t("floorplanEditor.applyLeft")}
                    </Button>
                    <Button size="small" onClick={() => applyLabelLength("right")}>
                      {t("floorplanEditor.applyRight")}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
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
                icon="separator"
                ariaLabel={t("floorplanEditor.separator")}
                title={t("floorplanEditor.separator")}
                active={mode === "drawSeparator"}
                onClick={() => {
                  setMode(mode === "drawSeparator" ? "select" : "drawSeparator");
                  setDrawStart(null);
                }}
              />
            </div>
            {selectedWall ? (
              <>
                <div className={styles.toolRow} style={{ marginTop: 4 }}>
                  {(["wall", "curtain", "separator"] as WallType[]).map((type) => (
                    <Button
                      key={type}
                      active={wallTypeOf(selectedWall) === type}
                      onClick={() => setWallType(type)}
                    >
                      {t(`floorplanEditor.wallType_${type}`)}
                    </Button>
                  ))}
                </div>
                <div className={styles.toolRow} style={{ marginTop: 4 }}>
                  <Button
                    onClick={() => {
                      const wall = selectedWall;
                      mutate(() => {
                        const halves = fp.splitWall(wall.id, wallMidpoint(wall));
                        if (halves) reassignOpeningsAfterSplit(wall, halves);
                      });
                    }}
                  >
                    {t("floorplanEditor.split")}
                  </Button>
                  <Button onClick={() => deleteWallEverywhere(selectedWall.id)}>
                    {t("floorplanEditor.delete")}
                  </Button>
                </div>
                {/* wall length (#339): shows the live length, edits stretch
                    the wall along its direction (endpoint a stays fixed) */}
                <label className={styles.field}>
                  <span>{t("floorplanEditor.wallLength")}</span>
                  <input
                    type="number"
                    min={0.1}
                    max={100}
                    step={0.01}
                    value={wallLengthDraft ?? (wallLengthMm(selectedWall) / 1000).toFixed(2)}
                    onChange={(e) => setWallLengthDraft(e.target.value)}
                    onBlur={commitWallLength}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitWallLength();
                    }}
                  />
                </label>
              </>
            ) : null}
          </section>
          {/* openings (#330): arm a door/window, click a wall to place it;
              drag a placed opening along the walls to move it */}
          <section>
            <h3>{t("floorplanEditor.openings")}</h3>
            <div className={styles.toolRow}>
              <Button
                icon="door"
                ariaLabel={t("floorplanEditor.door")}
                title={t("floorplanEditor.door")}
                active={mode === "placeOpening" && openingKind === "door"}
                onClick={() => {
                  const disarm = mode === "placeOpening" && openingKind === "door";
                  setOpeningKind("door");
                  setMode(disarm ? "select" : "placeOpening");
                }}
              />
              <Button
                icon="window"
                ariaLabel={t("floorplanEditor.window")}
                title={t("floorplanEditor.window")}
                active={mode === "placeOpening" && openingKind === "window"}
                onClick={() => {
                  const disarm = mode === "placeOpening" && openingKind === "window";
                  setOpeningKind("window");
                  setMode(disarm ? "select" : "placeOpening");
                }}
              />
            </div>
            {selectedOpening ? (
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button
                  onClick={() => {
                    mutate(() =>
                      applyOpenings(openingsRef.current.filter((o) => o.id !== selectedOpening.id)),
                    );
                    setSelection(null);
                  }}
                >
                  {t("floorplanEditor.delete")}
                </Button>
              </div>
            ) : null}
          </section>
          {/* area template library (#330 phase 2): drag onto the canvas, or
              click then click the plan (touch-friendly fallback) */}
          <section>
            <h3>{t("floorplanEditor.templates")}</h3>
            <div className={styles.templateList}>
              {AREA_TEMPLATES.map((tpl) => {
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
          {/* stage zones (#352): grid template, zone list, per-zone editing */}
          <section>
            <h3>{t("floorplanEditor.zones")}</h3>
            <div className={styles.toolRow}>
              <Button
                onClick={generateZoneTemplate}
                title={t(`floorplanEditor.gridSource_${stageFrontInfo.source}`)}
              >
                {t("floorplanEditor.generateGrid")}
              </Button>
              <Button onClick={addZone}>{t("floorplanEditor.addZone")}</Button>
              <Button onClick={clearZones} disabled={zones.length === 0}>
                {t("floorplanEditor.clearZones")}
              </Button>
            </div>
            {stageFrontInfo.source === "seats" || stageFrontInfo.source === "default" ? (
              <p className={styles.hint}>{t("floorplanEditor.gridOrientationHint")}</p>
            ) : null}
            {!areas.some((a) => a.data?.isStage) ? (
              <p className={styles.hint}>{t("floorplanEditor.noStageArea")}</p>
            ) : null}
            {selectedArea ? (
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button onClick={zoneFromArea}>{t("floorplanEditor.zoneFromArea")}</Button>
              </div>
            ) : null}
            {zones.length > 0 ? (
              <div className={styles.zoneList}>
                {zones.map((z) => {
                  const active = selection?.kind === "zone" && selection.id === z.id;
                  return (
                    <div
                      key={z.id}
                      className={active ? styles.zoneRowActive : styles.zoneRow}
                      onClick={() => setSelection({ kind: "zone", id: z.id })}
                    >
                      <input
                        type="color"
                        value={z.color ?? "#3b82f6"}
                        title={t("floorplanEditor.zones")}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const color = e.target.value;
                          mutate(() =>
                            applyZones(
                              zonesRef.current.map((x) => (x.id === z.id ? { ...x, color } : x)),
                            ),
                          );
                        }}
                      />
                      <div className={styles.zoneNames}>
                        <input
                          type="text"
                          key={`${z.id}-name-${z.name}`}
                          defaultValue={z.name}
                          title={t("floorplanEditor.zoneNameEn")}
                          placeholder={t("floorplanEditor.zoneNameEn")}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => commitZoneName(z.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                        />
                        <input
                          type="text"
                          key={`${z.id}-fr-${z.frName ?? ""}`}
                          defaultValue={z.frName ?? ""}
                          title={t("floorplanEditor.zoneNameFr")}
                          placeholder={t("floorplanEditor.zoneNameFr")}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => commitZoneFrName(z.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                        />
                      </div>
                      <input
                        type="text"
                        className={styles.zoneShorthand}
                        key={`${z.id}-sh-${z.shorthand ?? ""}`}
                        defaultValue={z.shorthand ?? ""}
                        placeholder={t("floorplanEditor.zoneShorthand")}
                        title={t("floorplanEditor.zoneShorthand")}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={(e) => commitZoneShorthand(z.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                      />
                      <Button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteZone(z.id);
                        }}
                      >
                        {t("floorplanEditor.delete")}
                      </Button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
          {selectedArea ? (
            <section>
              <h3>{t("floorplanEditor.areas")}</h3>
              <label className={styles.field}>
                <span>{t("floorplanEditor.areaName")}</span>
                <input
                  type="text"
                  value={areaNameDraft ?? selectedArea.data?.name ?? ""}
                  onChange={(e) => setAreaNameDraft(e.target.value)}
                  onBlur={commitAreaName}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitAreaName();
                  }}
                />
              </label>
              <label className={styles.field}>
                <span>{t("floorplanEditor.floorMaterial")}</span>
                <select
                  value={selectedArea.data?.floorMaterial ?? ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    mutate(() =>
                      fp.setRoomData(selectedArea.id, {
                        ...selectedArea.data,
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
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button onClick={toggleStageArea} active={selectedArea.data?.isStage === true}>
                  {selectedArea.data?.isStage
                    ? t("floorplanEditor.unsetStage")
                    : t("floorplanEditor.setStage")}
                </Button>
                {selectedArea.data?.isStage ? (
                  <Button onClick={() => setFrontPickArmed((v) => !v)} active={frontPickArmed}>
                    {t("floorplanEditor.pickFrontEdge")}
                  </Button>
                ) : null}
              </div>
              {selectedArea.data?.isStage && frontPickArmed ? (
                <p className={styles.hint}>{t("floorplanEditor.frontEdgeHint")}</p>
              ) : null}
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
