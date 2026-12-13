import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BlockingToolbar } from "./blocking-tab-toolbar";
import { BlockingTabToolbarContextProvider } from "./blocking-tab-toolbar.context";
import { PANELS_LAYOUT_STORAGE_KEY } from "./blocking-panels-layout.lib";
import { TIMELINE_POSITION_STORAGE_KEY } from "./blocking-timeline-position.lib";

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

  it("docked mode: dock actions in an icon-only 'Panels layout' group, no per-panel toggles; dock mode persisted", () => {
    renderToolbar();
    // the 3 dock actions are regrouped and icon-only
    const group = screen.getByRole("group", { name: "Panels layout" });
    for (const name of ["Dock panels left", "Dock panels right", "Float panels"]) {
      const btn = screen.getByRole("button", { name });
      expect(group.contains(btn)).toBe(true);
      expect(btn.textContent?.trim()).toBe(""); // icon-only
    }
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
    expect(saved.floatVisible.cues).toBe(false);
    // switching back to a docked mode keeps the floating visibility as-is
    // (per-mode persistence): in the dock all panels are visible anyway
    fireEvent.click(screen.getByRole("button", { name: "Dock panels left" }));
    saved = JSON.parse(localStorage.getItem(PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.dockMode).toBe("left");
    expect(saved.floatVisible.cues).toBe(false);
    // ...and switching back to float restores the hidden panel
    fireEvent.click(screen.getByRole("button", { name: "Float panels" }));
    expect(screen.queryByRole("button", { name: "Cues" })).not.toBeNull();
  });
});

describe("BlockingToolbar timeline position setting (#312)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("toggles the timeline between bottom (default, pressed) and top, persisted", () => {
    renderToolbar();
    const btn = screen.getByRole("button", { name: "Timeline position" });
    expect(btn.getAttribute("aria-pressed")).toBe("true"); // bottom = active
    fireEvent.click(btn);
    expect(localStorage.getItem(TIMELINE_POSITION_STORAGE_KEY)).toBe("top");
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(btn);
    expect(localStorage.getItem(TIMELINE_POSITION_STORAGE_KEY)).toBe("bottom");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
  });

  it("restores a stored position on mount", () => {
    localStorage.setItem(TIMELINE_POSITION_STORAGE_KEY, "top");
    renderToolbar();
    expect(
      screen.getByRole("button", { name: "Timeline position" }).getAttribute("aria-pressed"),
    ).toBe("false");
  });
});
