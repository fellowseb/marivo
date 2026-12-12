import type { AppRouterOutput } from "@marivo/api";

/** Annotation as returned by the annotations.list tRPC route (#310). */
export type ScriptAnnotation = AppRouterOutput["annotations"]["list"]["annotations"][number];

export interface CharRange {
  start: number;
  end: number;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** sort + merge overlapping/adjacent ranges (extra fields of the first range of a group are kept) */
export function mergeRanges<T extends CharRange>(ranges: T[]): T[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: T[] = [];
  for (const r of sorted) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) {
      last.end = Math.max(last.end, r.end);
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

/**
 * Wrap the given char ranges of `text` in blue highlight spans. The spans use
 * `display: contents` so they generate no box: the text keeps its exact inline
 * layout (and caret offsets) while being colored (#310). The text is HTML-
 * escaped first, so callers must pass raw text here.
 */
export function annotateRangesToHtml(
  text: string,
  ranges: (CharRange & { annotationId?: string })[],
  className: string,
): string {
  const merged = mergeRanges(
    ranges
      .map((r) => ({
        start: Math.max(0, Math.min(r.start, text.length)),
        end: Math.max(0, Math.min(r.end, text.length)),
        annotationId: r.annotationId,
      }))
      .filter((r) => r.end > r.start),
  );
  if (merged.length === 0) return escapeHtml(text);
  let out = "";
  let pos = 0;
  for (const r of merged) {
    out += escapeHtml(text.slice(pos, r.start));
    const idAttr = r.annotationId ? ` data-annotation-id="${escapeHtml(r.annotationId)}"` : "";
    out += `<span class="${className}"${idAttr} style="display: contents">${escapeHtml(text.slice(r.start, r.end))}</span>`;
    pos = r.end;
  }
  out += escapeHtml(text.slice(pos));
  return out;
}

/**
 * Char offset of (node, offset) within `container`, counting text nodes and
 * <br> as one char each (the rendered line HTML is text + <br> + highlight
 * spans). Returns null when (node, offset) is not inside container.
 */
export function charOffsetIn(container: Node, node: Node, offset: number): number | null {
  let total = 0;
  let found = false;
  const walk = (n: Node): void => {
    if (found) return;
    if (n === node) {
      total += offset;
      found = true;
      return;
    }
    if (n.nodeType === Node.TEXT_NODE) {
      total += (n.textContent ?? "").length;
      return;
    }
    if (n.nodeName === "BR") {
      total += 1;
      return;
    }
    for (const child of Array.from(n.childNodes)) {
      if (found) return;
      walk(child);
    }
  };
  walk(container);
  return found ? total : null;
}

/**
 * Map a DOM selection to char offsets within `container` (the line's text
 * element). Returns null when the selection is empty or outside the container.
 */
export function selectionToRange(container: HTMLElement, selection: Selection): CharRange | null {
  if (selection.isCollapsed || selection.rangeCount === 0) return null;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  if (!anchorNode || !focusNode) return null;
  if (!container.contains(anchorNode) || !container.contains(focusNode)) return null;
  const a = charOffsetIn(container, anchorNode, anchorOffset);
  const b = charOffsetIn(container, focusNode, focusOffset);
  if (a === null || b === null) return null;
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

/** group annotations by line id */
export function annotationsByLine(
  annotations: ScriptAnnotation[],
): Map<string, ScriptAnnotation[]> {
  const map = new Map<string, ScriptAnnotation[]>();
  for (const a of annotations) {
    const list = map.get(a.lineId) ?? [];
    list.push(a);
    map.set(a.lineId, list);
  }
  return map;
}

/** annotations sorted by the script's line order (for Previous/Next) */
export function sortAnnotationsByLineOrder(
  annotations: ScriptAnnotation[],
  linesOrder: string[],
): ScriptAnnotation[] {
  const pos = new Map(linesOrder.map((id, i) => [id, i]));
  return [...annotations].sort(
    (a, b) =>
      (pos.get(a.lineId) ?? Number.MAX_SAFE_INTEGER) -
        (pos.get(b.lineId) ?? Number.MAX_SAFE_INTEGER) ||
      (a.startChar ?? -1) - (b.startChar ?? -1) ||
      a.createdDate.getTime() - b.createdDate.getTime(),
  );
}

/** ranged annotations of a line as char ranges tagged with their annotation id (whole-line ones excluded) */
export function rangesForLine(
  annotations: ScriptAnnotation[] | undefined,
): (CharRange & { annotationId: string })[] {
  return (annotations ?? [])
    .filter((a) => a.startChar != null && a.endChar != null)
    .map((a) => ({ start: a.startChar as number, end: a.endChar as number, annotationId: a.id }));
}

export interface BubbleLayoutItem {
  id: string;
  /** line top, container-relative (mm of the layout pass = px here) */
  lineTop: number;
  /** measured bubble height in px */
  height: number;
}

/**
 * Stack bubbles next to their line without overlapping: sorted by line top,
 * each bubble is pushed down below the previous one when they would overlap.
 */
export function layoutBubbles(items: BubbleLayoutItem[], gap = 8): Map<string, number> {
  const sorted = [...items].sort((a, b) => a.lineTop - b.lineTop);
  const out = new Map<string, number>();
  let prevBottom = -Infinity;
  for (const item of sorted) {
    const top = Math.max(item.lineTop, prevBottom + gap);
    out.set(item.id, top);
    prevBottom = top + item.height;
  }
  return out;
}
