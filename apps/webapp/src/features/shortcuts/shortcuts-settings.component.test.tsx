import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_SHORTCUTS, type ShortcutsMap } from "@marivo/utils";
import ShortcutsSettings from "./shortcuts-settings.component";

const setShortcut = vi.fn();
const resetShortcuts = vi.fn();
let current: ShortcutsMap = { ...DEFAULT_SHORTCUTS };

vi.mock("./shortcuts.context.tsx", () => ({
  useShortcuts: () => ({
    shortcuts: current,
    setShortcut: (action: string, binding: unknown) => {
      current = { ...current, [action]: binding };
      setShortcut(action, binding);
    },
    resetShortcuts: () => {
      current = { ...DEFAULT_SHORTCUTS };
      resetShortcuts();
    },
  }),
}));

describe("ShortcutsSettings (#69)", () => {
  afterEach(() => {
    cleanup();
    setShortcut.mockClear();
    resetShortcuts.mockClear();
    current = { ...DEFAULT_SHORTCUTS };
  });

  it("lists every action with its current binding", () => {
    render(<ShortcutsSettings />);
    for (const label of [
      "Play / pause",
      "Stop",
      "Previous line",
      "Next line",
      "Previous word",
      "Next word",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText("K")).toBeTruthy(); // default playPause
    expect(screen.getByText("Left")).toBeTruthy(); // default previousWord
  });

  it("rebinds an action by capturing the next key press", () => {
    render(<ShortcutsSettings />);
    fireEvent.click(screen.getAllByText("Rebind")[0]); // playPause row
    fireEvent.keyDown(window, { key: "p", ctrlKey: true });
    expect(setShortcut).toHaveBeenCalledWith("playPause", {
      key: "p",
      ctrl: true,
      alt: false,
      shift: false,
      meta: false,
    });
  });

  it("Escape cancels a rebind without changing anything", () => {
    render(<ShortcutsSettings />);
    fireEvent.click(screen.getAllByText("Rebind")[0]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(setShortcut).not.toHaveBeenCalled();
  });

  it("resets to defaults", () => {
    render(<ShortcutsSettings />);
    fireEvent.click(screen.getByText("Reset to defaults"));
    expect(resetShortcuts).toHaveBeenCalledTimes(1);
  });
});
