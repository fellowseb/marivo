import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type Konva from "konva";
import { Circle, Group as KonvaGroup, Layer, Line, Rect, Stage } from "react-konva";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import { STAGE_COLORS } from "./blocking.config";
import {
  elementPoints,
  hitElement,
  hitPointIndex,
  isWallLike,
  makeEdgeElement,
  makeSeatElement,
  moveElementPoint,
  SEPARATOR_ROLE,
  splitElement,
  translateElement,
  type PtMm,
} from "./blocking-floorplan-edit.lib";
import type { BackgroundElement, StagePlanState } from "./stage-plan.models";
import { DEFAULT_STAGE_GRID_MM, fitScalePxPerMm, snapMmToGrid } from "./stage-state.lib";
import styles from "./blocking-floorplan-editor-dialog.module.css";

/**
 * Floorplan editor modal (#308): a bigger 2D view of the stage plan with a
 * tools panel on the right. Only the background (walls, separators, furniture)
 * is edited and rendered here — characters and props stay hidden while the
 * modal is open. Changes are local until "Save", which commits the whole
 * StagePlanState through the usual stage commit (autosave + undo).
 */

type EditMode = "select" | "createWall" | "createSeparator" | "placeSeat";

export interface FloorplanEditorDialogProps {
  state: StagePlanState;
  onClose: () => void;
  onSave: (next: StagePlanState) => void;
}

/** fixed CSS box of the editor canvas (px); the plan is fit inside, centered */
export const EDITOR_CANVAS_W = 760;
export const EDITOR_CANVAS_H = 540;

/** click tolerance for node handles / element hit, in mm */
const NODE_TOL_MM = 300;
const HIT_TOL_MM = 150;

export function FloorplanEditorDialog(props: FloorplanEditorDialogProps) {
  const { t } = useTranslation("blocking");
  const dims = props.state.plan.dimensionsMm;
  // draft of the background elements; saved only on explicit Save
  const [elements, setElements] = useState<BackgroundElement[]>(
    props.state.plan.background.elements,
  );
  const [mode, setMode] = useState<EditMode>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PtMm[]>([]);
  const [cursor, setCursor] = useState<PtMm | null>(null);
  const drag = useRef<
    | { kind: "body"; id: string; start: PtMm; orig: BackgroundElement }
    | { kind: "node"; id: string; index: number }
    | null
  >(null);

  const scale = fitScalePxPerMm(dims, EDITOR_CANVAS_W, EDITOR_CANVAS_H);
  const offsetX = (EDITOR_CANVAS_W - dims.width * scale) / 2;
  const offsetY = (EDITOR_CANVAS_H - dims.height * scale) / 2;

  const selected = elements.find((el) => el.id === selectedId) ?? null;

  const toMm = (e: Konva.KonvaEventObject<MouseEvent>): PtMm => {
    const pos = e.target.getStage()?.getPointerPosition();
    if (!pos) return { xMm: 0, yMm: 0 };
    return { xMm: (pos.x - offsetX) / scale, yMm: (pos.y - offsetY) / scale };
  };
  const snap = (p: PtMm): PtMm => ({
    xMm: snapMmToGrid(p.xMm, DEFAULT_STAGE_GRID_MM),
    yMm: snapMmToGrid(p.yMm, DEFAULT_STAGE_GRID_MM),
  });

  const finishEdge = useCallback(() => {
    const kind: "wall" | "separator" = mode === "createSeparator" ? "separator" : "wall";
    if (pending.length >= 2) {
      const el = makeEdgeElement(`edge-${crypto.randomUUID()}`, pending, kind);
      setElements((els) => [...els, el]);
      setSelectedId(el.id);
    }
    setPending([]);
    setMode("select");
  }, [mode, pending]);

  // ESC cancels a pending edge first, then closes the modal; Enter finishes it
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pending.length > 0) {
          setPending([]);
          setMode("select");
        } else {
          props.onClose();
        }
      }
      if (e.key === "Enter" && pending.length >= 2) finishEdge();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [pending, finishEdge, props.onClose]);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = snap(toMm(e));
    if (mode === "createWall" || mode === "createSeparator") {
      setPending((pts) => [...pts, p]);
      return;
    }
    if (mode === "placeSeat") {
      const el = makeSeatElement(`seat-${crypto.randomUUID()}`, p);
      setElements((els) => [...els, el]);
      setSelectedId(el.id);
      return;
    }
    // select mode: node handle of the selected element first, then body, then deselect
    if (selected) {
      const idx = hitPointIndex(selected, p, NODE_TOL_MM);
      if (idx !== null) {
        drag.current = { kind: "node", id: selected.id, index: idx };
        return;
      }
    }
    for (let i = elements.length - 1; i >= 0; i--) {
      if (hitElement(elements[i], p, HIT_TOL_MM)) {
        setSelectedId(elements[i].id);
        drag.current = { kind: "body", id: elements[i].id, start: p, orig: elements[i] };
        return;
      }
    }
    setSelectedId(null);
  };

  const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const p = toMm(e);
    setCursor(p);
    const d = drag.current;
    if (!d) return;
    const sp = snap(p);
    setElements((els) =>
      els.map((el) => {
        if (el.id !== d.id) return el;
        if (d.kind === "node") return moveElementPoint(el, d.index, sp);
        return translateElement(d.orig, sp.xMm - d.start.xMm, sp.yMm - d.start.yMm);
      }),
    );
  };

  const handleMouseUp = () => {
    drag.current = null;
  };

  const handleSave = () => {
    props.onSave({
      ...props.state,
      plan: {
        ...props.state.plan,
        background: { ...props.state.plan.background, elements },
      },
    });
  };

  const hint =
    mode === "createWall" || mode === "createSeparator"
      ? t("floorplanEditor.hintCreateEdge")
      : mode === "placeSeat"
        ? t("floorplanEditor.hintPlaceSeat")
        : t("floorplanEditor.hintSelect");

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
        <div className={styles.canvasBox}>
          <Stage
            width={EDITOR_CANVAS_W}
            height={EDITOR_CANVAS_H}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onDblClick={() => {
              if (mode === "createWall" || mode === "createSeparator") finishEdge();
            }}
          >
            <Layer>
              <KonvaGroup x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
                <Rect
                  x={0}
                  y={0}
                  width={dims.width}
                  height={dims.height}
                  fill={STAGE_COLORS.floorFill}
                  stroke={STAGE_COLORS.floorStroke}
                  strokeWidth={40}
                  listening={false}
                />
                {elements.map((el) => {
                  const g = el.geometry;
                  const isSel = el.id === selectedId;
                  if (g.kind === "rect") {
                    const isWall = el.semantics.type === "wall";
                    const isSeat = el.semantics.type === "seat";
                    return (
                      <Rect
                        key={el.id}
                        x={g.xMm}
                        y={g.yMm}
                        width={g.widthMm}
                        height={g.heightMm}
                        fill={
                          isWall
                            ? STAGE_COLORS.wallFill
                            : isSeat
                              ? STAGE_COLORS.armchairSeat
                              : STAGE_COLORS.backgroundFill
                        }
                        stroke={
                          isWall
                            ? STAGE_COLORS.wallStroke
                            : isSeat
                              ? STAGE_COLORS.armchairBack
                              : STAGE_COLORS.backgroundStroke
                        }
                        strokeWidth={isSel ? 80 : 20}
                        dash={el.style?.role === SEPARATOR_ROLE ? [300, 150] : undefined}
                      />
                    );
                  }
                  if (g.kind === "path") {
                    const isWall = el.semantics.type === "wall";
                    const isSep = el.style?.role === SEPARATOR_ROLE;
                    return (
                      <Line
                        key={el.id}
                        points={g.points.flatMap((p) => [p.xMm, p.yMm])}
                        closed={false}
                        stroke={isWall ? STAGE_COLORS.wallStroke : STAGE_COLORS.backgroundStroke}
                        strokeWidth={isWall ? 100 : 50}
                        dash={isSep ? [300, 150] : undefined}
                        lineCap="round"
                        lineJoin="round"
                      />
                    );
                  }
                  return (
                    <Rect
                      key={el.id}
                      x={g.xMm}
                      y={g.yMm}
                      width={g.widthMm}
                      height={g.heightMm}
                      stroke={STAGE_COLORS.backgroundStroke}
                      dash={[200, 100]}
                    />
                  );
                })}
                {selected
                  ? (elementPoints(selected) ?? []).map((pt, i) => (
                      <Circle
                        key={`node-${i}`}
                        x={pt.xMm}
                        y={pt.yMm}
                        radius={150}
                        fill="#ffffff"
                        stroke={STAGE_COLORS.current}
                        strokeWidth={40}
                      />
                    ))
                  : null}
                {pending.map((p, i) => (
                  <Circle
                    key={`pending-${i}`}
                    x={p.xMm}
                    y={p.yMm}
                    radius={120}
                    fill={STAGE_COLORS.current}
                  />
                ))}
                {pending.length > 0 && cursor ? (
                  <Line
                    points={[...pending, cursor].flatMap((p) => [p.xMm, p.yMm])}
                    stroke={STAGE_COLORS.current}
                    strokeWidth={50}
                    dash={[200, 100]}
                    lineCap="round"
                  />
                ) : null}
              </KonvaGroup>
            </Layer>
          </Stage>
        </div>
        <aside className={styles.tools}>
          <section>
            <h3>{t("floorplanEditor.walls")}</h3>
            <div className={styles.toolRow}>
              <Button
                active={mode === "createWall"}
                onClick={() => setMode(mode === "createWall" ? "select" : "createWall")}
              >
                {t("floorplanEditor.wall")}
              </Button>
              <Button
                active={mode === "createSeparator"}
                onClick={() => setMode(mode === "createSeparator" ? "select" : "createSeparator")}
              >
                {t("floorplanEditor.roomSeparator")}
              </Button>
            </div>
            {selected && isWallLike(selected) ? (
              <div className={styles.toolRow} style={{ marginTop: 4 }}>
                <Button
                  onClick={() =>
                    setElements((els) =>
                      els.map((el) => (el.id === selected.id ? splitElement(el) : el)),
                    )
                  }
                >
                  {t("floorplanEditor.split")}
                </Button>
              </div>
            ) : null}
          </section>
          <section>
            <h3>{t("floorplanEditor.furniture")}</h3>
            <button
              type="button"
              className={mode === "placeSeat" ? styles.catalogItemActive : styles.catalogItem}
              onClick={() => setMode(mode === "placeSeat" ? "select" : "placeSeat")}
            >
              {t("floorplanEditor.seat")}
            </button>
          </section>
          <p className={styles.hint}>{hint}</p>
        </aside>
      </div>
    </Dialog>
  );
}

export default FloorplanEditorDialog;
