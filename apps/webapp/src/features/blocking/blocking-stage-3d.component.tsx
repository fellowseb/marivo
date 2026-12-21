import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildScene3d,
  fitProjection,
  projectScene,
  shade,
  type ProjectedShape,
} from "./blocking-3d.lib";
import type { Pose } from "./blocking.models";
import type { StagePlanState } from "./stage-plan.models";
import { useAnimatedOrientation } from "./use-animated-orientation";

export interface BlockingStage3dProps {
  state: StagePlanState;
  /** accessible name for the 3D view region */
  label: string;
  /** resolved element poses at the playhead (#249): animates the view */
  poseByElement?: ReadonlyMap<string, Pose>;
  /** camera yaw around the scene: 0 = front-right, 90 = front-left side.
   *  Changes are smoothly animated (eased over ~450ms, #330). */
  orientationDeg?: number;
}

/**
 * Isometric 3D view of the stage plan (#330 phase 4, plan milestone 2).
 *
 * Renderer: 2D canvas isometric projection + painter's algorithm (plan
 * option B) — no WebGL, no new dependency, works on mobile WebViews. The
 * geometry comes from the package's renderer-agnostic extrude output, so a
 * three.js renderer (option A) can replace the projection later.
 *
 * View-only demo: no picking/editing yet (plan milestone 4).
 */
export function BlockingStage3d(props: BlockingStage3dProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  // measure the container (clientWidth/Height exclude any border)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () =>
      setSize({ width: Math.max(50, el.clientWidth), height: Math.max(50, el.clientHeight) });
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // the camera yaw eases towards the requested orientation instead of
  // jumping: each frame re-projects the scene at an intermediate angle
  const orientationDeg = useAnimatedOrientation(props.orientationDeg ?? 0);

  const scene = useMemo(
    () => buildScene3d(props.state, props.poseByElement, orientationDeg),
    [props.state, props.poseByElement, orientationDeg],
  );
  const shapes = useMemo(
    () => projectScene(scene.faces, scene.billboards, orientationDeg, scene.shadows),
    [scene, orientationDeg],
  );
  const fit = useMemo(() => {
    const points = shapes.flatMap((s) => {
      if (s.kind === "polygon") return s.points;
      // circles and shadows: bound by the center ± the largest semi-axis
      const r = s.kind === "circle" ? s.radius : Math.max(s.radiusX, s.radiusY);
      return [
        { x: s.center.x - r, y: s.center.y - r },
        { x: s.center.x + r, y: s.center.y + r },
      ];
    });
    return fitProjection(points, size?.width ?? 0, size?.height ?? 0);
  }, [shapes, size]);

  // draw whenever the projection, fit or size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const toScreen = (p: { x: number; y: number }) => ({
      x: p.x * fit.scale + fit.offsetX,
      y: p.y * fit.scale + fit.offsetY,
    });

    for (const shape of shapes) {
      drawShape(ctx, shape, scene, toScreen, fit.scale);
    }
  }, [shapes, fit, size, scene]);

  return (
    <div
      ref={wrapRef}
      style={{ width: "100%", height: "100%" }}
      role="img"
      aria-label={props.label}
    >
      {size ? (
        <canvas
          ref={canvasRef}
          style={{ width: size.width, height: size.height, display: "block" }}
        />
      ) : null}
    </div>
  );
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: ProjectedShape,
  scene: ReturnType<typeof buildScene3d>,
  toScreen: (p: { x: number; y: number }) => { x: number; y: number },
  scale: number,
) {
  if (shape.kind === "shadow") {
    // soft blob shadow (#347): unit-circle radial gradient mapped through
    // translate/rotate/scale onto the projected floor ellipse
    const c = toScreen(shape.center);
    const rx = shape.radiusX * scale;
    const ry = shape.radiusY * scale;
    if (rx < 0.5 || ry < 0.5) return;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(shape.rotation);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, "rgba(15, 12, 10, 0.32)");
    gradient.addColorStop(0.55, "rgba(15, 12, 10, 0.2)");
    gradient.addColorStop(1, "rgba(15, 12, 10, 0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
    return;
  }
  if (shape.kind === "circle") {
    const c = toScreen(shape.center);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1, shape.radius * scale), 0, 2 * Math.PI);
    ctx.fillStyle = shade({ x: 0, y: 0, z: 1 }, scene.circleColorOf(shape.id));
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  shape.points.forEach((p, i) => {
    const s = toScreen(p);
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = shade(
    shape.normal,
    scene.colorOf(shape.id, shape.faceKind),
    scene.materialOf(shape.id),
  );
  ctx.fill();
  if (shape.strokeEdges) {
    // subdivided cell: seal antialiasing seams between cells with a
    // fill-colored stroke, then outline only the original face boundary
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    for (const [i, j] of shape.strokeEdges) {
      const a = toScreen(shape.points[i]);
      const b = toScreen(shape.points[j]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    return;
  }
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export default BlockingStage3d;
