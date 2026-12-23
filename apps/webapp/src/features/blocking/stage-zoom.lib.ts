/**
 * User zoom on top of the fit projection, shared by the 2D (Konva) and 3D
 * (isometric canvas) stage views (#360). Both renderers compute a "fit"
 * transform (scale + offsets mapping world units to viewport pixels); the
 * zoom view multiplies the scale and shifts the offsets so the zoom steps
 * around the viewport center. Reframe restores the plain fit.
 */

export interface ViewFit {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface ZoomView {
  /** multiplier on the fit scale (1 = plain fit) */
  zoom: number;
  /** pan offset in viewport pixels (reserved; the buttons only zoom) */
  dx: number;
  dy: number;
}

/** the plain fit view (reframe target) */
export const REFRAME_VIEW: ZoomView = { zoom: 1, dx: 0, dy: 0 };

/** multiplicative step of the zoom in/out buttons */
export const ZOOM_STEP = 1.25;

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 8;

/** Multiply the zoom by `factor`, clamped to [MIN_ZOOM, MAX_ZOOM]. */
export function zoomBy(view: ZoomView, factor: number): ZoomView {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
  return { ...view, zoom };
}

/**
 * Apply a zoom view on top of a fit transform. The zoom pivots around the
 * viewport center: the world point displayed at the center stays fixed while
 * everything scales around it.
 */
export function zoomedFit(
  fit: ViewFit,
  viewWidth: number,
  viewHeight: number,
  view: ZoomView,
): ViewFit {
  const cx = viewWidth / 2;
  const cy = viewHeight / 2;
  return {
    scale: fit.scale * view.zoom,
    offsetX: cx + (fit.offsetX - cx) * view.zoom + view.dx,
    offsetY: cy + (fit.offsetY - cy) * view.zoom + view.dy,
  };
}
