import { describe, it, expect, afterEach } from "vitest";
import {
  BLOCKING_PANEL_IDS,
  defaultPanelsLayout,
  loadPanelsLayout,
  savePanelsLayout,
  PANELS_LAYOUT_STORAGE_KEY,
} from "./blocking-panels-layout.lib";

describe("blocking panels layout persistence (#253)", () => {
  afterEach(() => localStorage.clear());

  it("default panel ids (Viewer/Floorplan in the cog menu, Playback in the timeline dialog, #312)", () => {
    expect([...BLOCKING_PANEL_IDS]).toEqual(["navigate", "stageDirections", "cues"]);
  });

  it("returns defaults when nothing is stored", () => {
    const layout = loadPanelsLayout();
    expect(layout.dockMode).toBe("right");
    expect(layout.floatVisible.cues).toBe(true);
    expect(layout.collapsed.navigate).toBe(false);
    expect(layout.positions).toEqual({});
  });

  it("roundtrips a modified layout through localStorage", () => {
    const layout = defaultPanelsLayout();
    layout.dockMode = "float";
    layout.floatVisible.cues = false;
    layout.collapsed.cues = true;
    layout.positions.navigate = { x: 120, y: 48 };
    savePanelsLayout(layout);
    const loaded = loadPanelsLayout();
    expect(loaded.dockMode).toBe("float");
    expect(loaded.floatVisible.cues).toBe(false);
    expect(loaded.collapsed.cues).toBe(true);
    expect(loaded.positions.navigate).toEqual({ x: 120, y: 48 });
  });

  it("falls back to defaults on corrupt or partial data", () => {
    localStorage.setItem(PANELS_LAYOUT_STORAGE_KEY, "{not json");
    expect(loadPanelsLayout().dockMode).toBe("right");
    localStorage.setItem(
      PANELS_LAYOUT_STORAGE_KEY,
      JSON.stringify({
        dockMode: "middle",
        floatVisible: { cues: false },
        positions: { cues: { x: 1 } },
      }),
    );
    const loaded = loadPanelsLayout();
    expect(loaded.dockMode).toBe("right"); // invalid mode rejected
    expect(loaded.floatVisible.cues).toBe(false); // valid entry kept
    expect(loaded.floatVisible.navigate).toBe(true); // missing entries defaulted
    expect(loaded.positions.cues).toBeUndefined(); // incomplete position rejected
  });
});
