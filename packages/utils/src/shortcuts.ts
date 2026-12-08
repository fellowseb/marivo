/**
 * Keyboard shortcut registry shared by the webapp (to render/edit bindings
 * and match key events) and the API (to validate persisted preferences).
 *
 * Bindings are stored per user in the `users.shortcuts` jsonb column as a
 * full map action -> binding; unknown/missing actions fall back to the
 * defaults so new actions appear automatically (#69).
 */

export const SHORTCUT_ACTIONS = [
  "playPause",
  "stop",
  "previousLine",
  "nextLine",
  "previousWord",
  "nextWord",
] as const;
export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number];

export interface ShortcutBinding {
  /** normalized `event.key` (lowercased), e.g. "k", "arrowleft", " " */
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

export type ShortcutsMap = Record<ShortcutAction, ShortcutBinding>;

const noMods = { ctrl: false, alt: false, shift: false, meta: false };

export const DEFAULT_SHORTCUTS: ShortcutsMap = {
  playPause: { key: "k", ...noMods },
  stop: { key: "s", ...noMods },
  previousLine: { key: "arrowup", ...noMods },
  nextLine: { key: "arrowdown", ...noMods },
  previousWord: { key: "arrowleft", ...noMods },
  nextWord: { key: "arrowright", ...noMods },
};

/** Normalize an `event.key` for storage/comparison: single chars and named
 * keys are lowercased ("ArrowLeft" -> "arrowleft", "K" -> "k"). */
export function normalizeKey(key: string): string {
  return key.toLowerCase();
}

export function isShortcutAction(value: unknown): value is ShortcutAction {
  return typeof value === "string" && (SHORTCUT_ACTIONS as readonly string[]).includes(value);
}

export function isShortcutBinding(value: unknown): value is ShortcutBinding {
  if (typeof value !== "object" || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    typeof b.key === "string" &&
    b.key.length > 0 &&
    typeof b.ctrl === "boolean" &&
    typeof b.alt === "boolean" &&
    typeof b.shift === "boolean" &&
    typeof b.meta === "boolean"
  );
}

/** Build a binding from a keyboard event; returns null for pure modifier
 * presses (Ctrl, Shift, …) which are not bindings on their own. */
export function bindingFromEvent(event: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): ShortcutBinding | null {
  const key = normalizeKey(event.key);
  if (["control", "shift", "alt", "meta"].includes(key)) return null;
  return {
    key,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
  };
}

export function eventMatchesBinding(
  event: { key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean },
  binding: ShortcutBinding,
): boolean {
  return (
    normalizeKey(event.key) === binding.key &&
    event.ctrlKey === binding.ctrl &&
    event.altKey === binding.alt &&
    event.shiftKey === binding.shift &&
    event.metaKey === binding.meta
  );
}

/** Parse a stored value (jsonb column / localStorage) into a full map,
 * keeping valid stored bindings and falling back to defaults for the rest. */
export function parseShortcuts(value: unknown): ShortcutsMap {
  const result = { ...DEFAULT_SHORTCUTS };
  if (typeof value !== "object" || value === null) return result;
  const record = value as Record<string, unknown>;
  for (const action of SHORTCUT_ACTIONS) {
    const candidate = record[action];
    if (isShortcutBinding(candidate)) {
      result[action] = { ...candidate, key: normalizeKey(candidate.key) };
    }
  }
  return result;
}

const KEY_DISPLAY_NAMES: Record<string, string> = {
  " ": "Space",
  arrowleft: "Left",
  arrowright: "Right",
  arrowup: "Up",
  arrowdown: "Down",
  escape: "Esc",
  enter: "Enter",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
};

/** Human-readable binding, e.g. "Ctrl+Shift+K" or "Left". */
export function formatBinding(binding: ShortcutBinding): string {
  const parts: string[] = [];
  if (binding.ctrl) parts.push("Ctrl");
  if (binding.alt) parts.push("Alt");
  if (binding.shift) parts.push("Shift");
  if (binding.meta) parts.push("Meta");
  const key = KEY_DISPLAY_NAMES[binding.key] ?? binding.key.toUpperCase();
  parts.push(key);
  return parts.join("+");
}
