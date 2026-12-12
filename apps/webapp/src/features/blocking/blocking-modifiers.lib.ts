import { safeSetItem } from "../../lib/safe-storage";

/**
 * Configurable timeline modifiers (#211), editable in Settings > Shortcuts.
 * Persisted to localStorage like the other blocking UI prefs (resolution,
 * WPM, speed); a window event keeps all open components in sync.
 */
export type Modifier = "shift" | "ctrl" | "alt" | "meta";

export const MODIFIERS: readonly Modifier[] = ["shift", "ctrl", "alt", "meta"] as const;

export type ModifierKey = "snapBypass" | "pinFollowers";

const STORAGE_KEYS: Record<ModifierKey, string> = {
  snapBypass: "marivo:blocking-mod-snap-bypass",
  pinFollowers: "marivo:blocking-mod-pin-followers",
};

const DEFAULTS: Record<ModifierKey, Modifier> = {
  snapBypass: "shift",
  pinFollowers: "ctrl",
};

export const MODIFIERS_CHANGED_EVENT = "marivo:blocking-modifiers-changed";

export function getBlockingModifier(key: ModifierKey): Modifier {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[key]);
    return MODIFIERS.includes(raw as Modifier) ? (raw as Modifier) : DEFAULTS[key];
  } catch {
    return DEFAULTS[key];
  }
}

export function getBlockingModifiers(): Record<ModifierKey, Modifier> {
  return {
    snapBypass: getBlockingModifier("snapBypass"),
    pinFollowers: getBlockingModifier("pinFollowers"),
  };
}

export function setBlockingModifier(key: ModifierKey, value: Modifier): void {
  try {
    safeSetItem(STORAGE_KEYS[key], value);
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(MODIFIERS_CHANGED_EVENT));
}

export function resetBlockingModifiers(): void {
  for (const key of Object.keys(STORAGE_KEYS) as ModifierKey[]) {
    try {
      localStorage.removeItem(STORAGE_KEYS[key]);
    } catch {
      // ignore
    }
  }
  window.dispatchEvent(new Event(MODIFIERS_CHANGED_EVENT));
}

/** Is the given modifier held on this keyboard/pointer event? */
export function modifierActive(
  e: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean },
  mod: Modifier,
): boolean {
  switch (mod) {
    case "shift":
      return e.shiftKey;
    case "ctrl":
      return e.ctrlKey;
    case "alt":
      return e.altKey;
    case "meta":
      return e.metaKey;
  }
}

export function formatModifier(mod: Modifier): string {
  return { shift: "Shift", ctrl: "Ctrl", alt: "Alt", meta: "Cmd" }[mod];
}
