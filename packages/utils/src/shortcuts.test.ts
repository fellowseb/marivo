import { describe, it, expect } from "vitest";
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_ACTIONS,
  bindingFromEvent,
  eventMatchesBinding,
  formatBinding,
  isShortcutBinding,
  normalizeKey,
  parseShortcuts,
} from "./shortcuts.ts";

describe("shortcuts", () => {
  it("defaults cover every action", () => {
    for (const action of SHORTCUT_ACTIONS) {
      expect(DEFAULT_SHORTCUTS[action]).toBeDefined();
      expect(isShortcutBinding(DEFAULT_SHORTCUTS[action])).toBe(true);
    }
  });

  it("normalizeKey lowercases named and single-char keys", () => {
    expect(normalizeKey("ArrowLeft")).toBe("arrowleft");
    expect(normalizeKey("K")).toBe("k");
    expect(normalizeKey(" ")).toBe(" ");
  });

  it("bindingFromEvent ignores pure modifier presses", () => {
    expect(
      bindingFromEvent({
        key: "Control",
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toBeNull();
    expect(
      bindingFromEvent({
        key: "Shift",
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
        metaKey: false,
      }),
    ).toBeNull();
  });

  it("bindingFromEvent captures modifiers + normalized key", () => {
    expect(
      bindingFromEvent({ key: "K", ctrlKey: true, altKey: false, shiftKey: true, metaKey: false }),
    ).toEqual({ key: "k", ctrl: true, alt: false, shift: true, meta: false });
  });

  it("eventMatchesBinding requires exact modifiers and key", () => {
    const b = { key: "k", ctrl: true, alt: false, shift: false, meta: false };
    expect(
      eventMatchesBinding(
        { key: "k", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false },
        b,
      ),
    ).toBe(true);
    expect(
      eventMatchesBinding(
        { key: "K", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false },
        b,
      ),
    ).toBe(true);
    expect(
      eventMatchesBinding(
        { key: "k", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false },
        b,
      ),
    ).toBe(false);
    expect(
      eventMatchesBinding(
        { key: "k", ctrlKey: true, altKey: false, shiftKey: true, metaKey: false },
        b,
      ),
    ).toBe(false);
  });

  it("parseShortcuts merges stored bindings over defaults and drops invalid ones", () => {
    const parsed = parseShortcuts({
      playPause: { key: " ", ctrl: false, alt: false, shift: false, meta: false },
      stop: { key: 42 },
      nextWord: { key: "ArrowRight", ctrl: true, alt: false, shift: false, meta: false },
      unknownAction: { key: "x", ctrl: false, alt: false, shift: false, meta: false },
    });
    expect(parsed.playPause.key).toBe(" ");
    expect(parsed.stop).toEqual(DEFAULT_SHORTCUTS.stop); // invalid -> default
    expect(parsed.nextWord).toEqual({
      key: "arrowright",
      ctrl: true,
      alt: false,
      shift: false,
      meta: false,
    });
    expect(parsed.previousLine).toEqual(DEFAULT_SHORTCUTS.previousLine);
  });

  it("parseShortcuts falls back to defaults for non-objects", () => {
    expect(parseShortcuts(null)).toEqual(DEFAULT_SHORTCUTS);
    expect(parseShortcuts("k")).toEqual(DEFAULT_SHORTCUTS);
    expect(parseShortcuts(undefined)).toEqual(DEFAULT_SHORTCUTS);
  });

  it("formatBinding renders modifiers and friendly key names", () => {
    expect(formatBinding(DEFAULT_SHORTCUTS.playPause)).toBe("K");
    expect(formatBinding(DEFAULT_SHORTCUTS.previousWord)).toBe("Left");
    expect(formatBinding({ key: "k", ctrl: true, alt: false, shift: true, meta: false })).toBe(
      "Ctrl+Shift+K",
    );
    expect(formatBinding({ key: " ", ctrl: false, alt: false, shift: false, meta: false })).toBe(
      "Space",
    );
  });
});
