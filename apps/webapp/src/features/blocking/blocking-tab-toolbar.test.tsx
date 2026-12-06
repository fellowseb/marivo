import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BlockingToolbar } from "./blocking-tab-toolbar";
import { BlockingTabToolbarContextProvider } from "./blocking-tab-toolbar.context";
import { PANELS_LAYOUT_STORAGE_KEY } from "./blocking-panels-layout.lib";

function renderToolbar() {
  return render(
    <BlockingTabToolbarContextProvider>
      <BlockingToolbar />
    </BlockingTabToolbarContextProvider>,
  );
}

describe("BlockingToolbar dock modes (#253)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("docked mode: dock actions present, no per-panel toggles; dock mode persisted", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Dock panels left" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dock panels right" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Float panels" })).toBeTruthy();
    // no per-panel show/hide in docked mode
    expect(screen.queryByRole("button", { name: "Playback" })).toBeNull();
    // switch to left dock: persisted
    fireEvent.click(screen.getByRole("button", { name: "Dock panels left" }));
    const saved = JSON.parse(localStorage.getItem(PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.dockMode).toBe("left");
  });

  it("float mode: per-panel toggles appear icon-only (no label text) and hide a panel", () => {
    renderToolbar();
    fireEvent.click(screen.getByRole("button", { name: "Float panels" }));
    const cuesBtn = screen.getByRole("button", { name: "Cues" });
    // icon-only: the button contains no text label
    expect(cuesBtn.textContent?.trim()).toBe("");
    fireEvent.click(cuesBtn);
    let saved = JSON.parse(localStorage.getItem(PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.visible.cues).toBe(false);
    // switching back to a docked mode re-shows all panels
    fireEvent.click(screen.getByRole("button", { name: "Dock panels left" }));
    saved = JSON.parse(localStorage.getItem(PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.dockMode).toBe("left");
    expect(saved.visible.cues).toBe(true);
  });
});
