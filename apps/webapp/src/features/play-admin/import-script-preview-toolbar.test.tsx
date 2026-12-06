import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ImportScriptPreviewToolbar } from "./import-script-preview-toolbar";
import {
  ScriptTabToolbarContextProvider,
  SCRIPT_PANELS_LAYOUT_STORAGE_KEY,
} from "../script-edition/script-tab-toolbar.context";

function renderToolbar() {
  return render(
    <ScriptTabToolbarContextProvider>
      <ImportScriptPreviewToolbar />
    </ScriptTabToolbarContextProvider>,
  );
}

describe("ImportScriptPreviewToolbar dock modes (#253)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("defaults to floating mode: dock actions in an icon-only 'Panels layout' group + icon-only per-panel toggles", () => {
    renderToolbar();
    const group = screen.getByRole("group", { name: "Panels layout" });
    for (const name of ["Dock panels left", "Dock panels right", "Float panels"]) {
      const btn = screen.getByRole("button", { name });
      expect(group.contains(btn)).toBe(true);
      expect(btn.textContent?.trim()).toBe("");
    }
    // floating mode: per-panel toggles are shown, icon-only
    for (const name of ["search", "navigate", "characters", "import selection"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn.textContent?.trim()).toBe("");
    }
    // hiding a panel in float mode persists the floating visibility
    fireEvent.click(screen.getByRole("button", { name: "search" }));
    const saved = JSON.parse(localStorage.getItem(SCRIPT_PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.dockMode).toBe("float");
    expect(saved.floatVisible.search).toBe(true);
  });

  it("docked mode: no per-panel toggles; dock mode persisted; floating visibility kept per-mode", () => {
    renderToolbar();
    fireEvent.click(screen.getByRole("button", { name: "search" })); // show search in float
    fireEvent.click(screen.getByRole("button", { name: "Dock panels right" }));
    const saved = JSON.parse(localStorage.getItem(SCRIPT_PANELS_LAYOUT_STORAGE_KEY)!);
    expect(saved.dockMode).toBe("right");
    expect(saved.floatVisible.search).toBe(true);
    // no per-panel show/hide in docked mode
    expect(screen.queryByRole("button", { name: "search" })).toBeNull();
    expect(screen.queryByRole("button", { name: "import selection" })).toBeNull();
    // back to float: the toggle is active again (per-mode visibility preserved)
    fireEvent.click(screen.getByRole("button", { name: "Float panels" }));
    const searchBtn = screen.getByRole("button", { name: "search" });
    expect(searchBtn.getAttribute("aria-pressed")).toBe("true");
  });
});
