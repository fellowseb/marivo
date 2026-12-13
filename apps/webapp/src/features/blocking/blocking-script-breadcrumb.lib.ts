export interface BreadcrumbOutlineEntry {
  lineId: string;
  heading: string;
  headingLevel: number;
}

/**
 * Breadcrumb of ancestor headings for a script line (#312): the heading
 * closest above the line, then its own ancestors (strictly decreasing
 * heading level) up to the root — but the root title heading (level 0)
 * is skipped. Returns the chain in root-first order, empty when the line
 * has no non-title heading above it.
 */
export function breadcrumbForLine(
  outline: BreadcrumbOutlineEntry[],
  linesOrder: string[],
  lineId: string | null,
): BreadcrumbOutlineEntry[] {
  if (!lineId) return [];
  const orderIdx = new Map(linesOrder.map((id, i) => [id, i]));
  const idx = orderIdx.get(lineId) ?? -1;
  if (idx < 0) return [];
  // outline entries whose heading line sits before the current line
  const before = outline.filter((h) => {
    const hi = orderIdx.get(h.lineId) ?? -1;
    return hi >= 0 && hi < idx;
  });
  if (before.length === 0) return [];
  // walk up from the closest heading through strictly-smaller-level ancestors
  const chain: BreadcrumbOutlineEntry[] = [before[before.length - 1]];
  let level = before[before.length - 1].headingLevel;
  for (let i = before.length - 2; i >= 0 && level > 0; i--) {
    if (before[i].headingLevel < level) {
      chain.unshift(before[i]);
      level = before[i].headingLevel;
    }
  }
  // skip the root title heading (level 0)
  return chain.filter((h) => h.headingLevel > 0);
}

/**
 * Tree glyph prefix for an outline row, as in the Navigate panel: level 0
 * (title) has none, other levels get a branch glyph plus one dash per level.
 */
export function outlineItemPrefix(headingLevel: number, isLast: boolean): string {
  if (headingLevel === 0) return "";
  return (isLast ? "└" : "├") + "─".repeat(headingLevel) + " ";
}
