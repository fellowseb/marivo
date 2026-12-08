import { describe, it, expect, afterEach } from "vitest";
import {
  getBlockingModifier,
  getBlockingModifiers,
  modifierActive,
  setBlockingModifier,
} from "./blocking-modifiers.lib";

describe("blocking modifiers (#211)", () => {
  afterEach(() => localStorage.clear());

  it("defaults to shift (snap bypass) and ctrl (pin)", () => {
    expect(getBlockingModifiers()).toEqual({ snapBypass: "shift", pinFollowers: "ctrl" });
  });

  it("persists and reloads a custom modifier", () => {
    setBlockingModifier("snapBypass", "alt");
    expect(getBlockingModifier("snapBypass")).toBe("alt");
    expect(getBlockingModifier("pinFollowers")).toBe("ctrl");
  });

  it("ignores unknown stored values", () => {
    localStorage.setItem("marivo:blocking-mod-snap-bypass", "nope");
    expect(getBlockingModifier("snapBypass")).toBe("shift");
  });

  it("modifierActive reads the right event flag", () => {
    expect(
      modifierActive({ shiftKey: true, ctrlKey: false, altKey: false, metaKey: false }, "shift"),
    ).toBe(true);
    expect(
      modifierActive({ shiftKey: false, ctrlKey: true, altKey: false, metaKey: false }, "ctrl"),
    ).toBe(true);
    expect(
      modifierActive({ shiftKey: true, ctrlKey: true, altKey: false, metaKey: false }, "alt"),
    ).toBe(false);
    expect(
      modifierActive({ shiftKey: false, ctrlKey: false, altKey: false, metaKey: true }, "meta"),
    ).toBe(true);
  });
});
