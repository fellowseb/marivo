import { describe, it, expect } from "vitest";
import { isShortcutSuppressedTarget } from "./shortcut-event.utils";

describe("isShortcutSuppressedTarget (#69)", () => {
  it("suppresses inside inputs, textareas, selects and contentEditable", () => {
    const input = document.createElement("input");
    expect(isShortcutSuppressedTarget(input)).toBe(true);
    const textarea = document.createElement("textarea");
    expect(isShortcutSuppressedTarget(textarea)).toBe(true);
    const select = document.createElement("select");
    expect(isShortcutSuppressedTarget(select)).toBe(true);
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    expect(isShortcutSuppressedTarget(editable)).toBe(true);
  });

  it("suppresses inside dialogs", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const child = document.createElement("button");
    dialog.appendChild(child);
    expect(isShortcutSuppressedTarget(child)).toBe(true);
  });

  it("allows plain buttons and the body", () => {
    expect(isShortcutSuppressedTarget(document.createElement("button"))).toBe(false);
    expect(isShortcutSuppressedTarget(document.body)).toBe(false);
    expect(isShortcutSuppressedTarget(null)).toBe(false);
  });
});
