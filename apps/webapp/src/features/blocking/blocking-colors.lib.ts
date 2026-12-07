import { STAGE_COLORS } from "./blocking.config";

/**
 * Resolve the "current" highlight colors from the live CSS tokens
 * (--color-accent / --color-accent-a13), so canvas (timeline) and Konva (2D
 * stage) render exactly what the Script viewer's .current line renders —
 * including oklch color-mix blending and the active theme/mode.
 *
 * Custom properties are returned as-specified by getComputedStyle, so we
 * probe a real element and read its computed background-color, which the
 * browser resolves to a concrete color string usable as canvas fillStyle /
 * Konva stroke. Results are cached per theme (data-theme + data-mode on
 * <html>); outside the DOM (tests) the STAGE_COLORS fallbacks are returned.
 */

export interface CurrentLineColors {
  /** opaque accent — border/outline of the current item */
  stroke: string;
  /** accent at 13% — background fill of the current item */
  fill: string;
}

let cache: { key: string; colors: CurrentLineColors } | null = null;

function resolveToken(token: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const probe = document.createElement("div");
  probe.style.display = "none";
  probe.style.backgroundColor = `var(${token})`;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).backgroundColor;
  probe.remove();
  // unresolved vars compute to transparent black — treat as missing
  if (!resolved || resolved === "transparent" || resolved === "rgba(0, 0, 0, 0)") {
    return fallback;
  }
  return resolved;
}

export function currentLineColors(): CurrentLineColors {
  if (typeof document === "undefined") {
    return { stroke: STAGE_COLORS.current, fill: STAGE_COLORS.currentFill };
  }
  const el = document.documentElement;
  const key = `${el.dataset.theme ?? ""}|${el.dataset.mode ?? ""}`;
  if (cache && cache.key === key) return cache.colors;
  const colors: CurrentLineColors = {
    stroke: resolveToken("--color-accent", STAGE_COLORS.current),
    fill: resolveToken("--color-accent", STAGE_COLORS.currentFill),
  };
  cache = { key, colors };
  return colors;
}
