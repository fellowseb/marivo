import { describe, it, expect, afterEach } from "vitest";
import { defaultPanelsLayout, loadPanelsLayout, savePanelsLayout } from "./panels-layout.lib";

const KEY = "marivo:test-panels-layout";
const IDS = ["search", "navigate", "characters"] as const;

describe("panels-layout.lib", () => {
  afterEach(() => localStorage.clear());

  it("returns defaults when nothing is stored", () => {
    const layout = loadPanelsLayout(KEY, IDS);
    expect(layout.dockMode).toBe("right");
    expect(layout.floatVisible).toEqual({ search: true, navigate: true, characters: true });
    expect(layout.collapsed).toEqual({ search: false, navigate: false, characters: false });
    expect(layout.positions).toEqual({});
  });

  it("supports per-page default dock mode and float visibility", () => {
    const layout = defaultPanelsLayout(IDS, { dockMode: "float", floatVisible: false });
    expect(layout.dockMode).toBe("float");
    expect(layout.floatVisible.search).toBe(false);
  });

  it("roundtrips a modified layout through localStorage", () => {
    const layout = defaultPanelsLayout(IDS);
    layout.dockMode = "float";
    layout.floatVisible.characters = false;
    layout.collapsed.navigate = true;
    layout.positions.search = { x: 120, y: 48 };
    savePanelsLayout(KEY, layout);
    const loaded = loadPanelsLayout(KEY, IDS);
    expect(loaded.dockMode).toBe("float");
    expect(loaded.floatVisible.characters).toBe(false);
    expect(loaded.collapsed.navigate).toBe(true);
    expect(loaded.positions.search).toEqual({ x: 120, y: 48 });
  });

  it("falls back to defaults on corrupt or partial data", () => {
    localStorage.setItem(KEY, "{not json");
    expect(loadPanelsLayout(KEY, IDS).dockMode).toBe("right");
    localStorage.setItem(
      KEY,
      JSON.stringify({
        dockMode: "middle",
        floatVisible: { search: false },
        positions: { search: { x: 1 } },
      }),
    );
    const loaded = loadPanelsLayout(KEY, IDS);
    expect(loaded.dockMode).toBe("right"); // invalid mode rejected
    expect(loaded.floatVisible.search).toBe(false); // valid entry kept
    expect(loaded.floatVisible.navigate).toBe(true); // missing entries defaulted
    expect(loaded.positions.search).toBeUndefined(); // incomplete position rejected
  });

  it("keeps layouts of different storage keys independent", () => {
    const a = defaultPanelsLayout(IDS);
    a.dockMode = "left";
    savePanelsLayout(KEY, a);
    savePanelsLayout("marivo:other", { ...defaultPanelsLayout(IDS), dockMode: "float" });
    expect(loadPanelsLayout(KEY, IDS).dockMode).toBe("left");
    expect(loadPanelsLayout("marivo:other", IDS).dockMode).toBe("float");
  });
});

describe("panels-layout.lib activePanel (issue 325, phone sheet accordion)", () => {
  afterEach(() => localStorage.clear());

  it("defaults to null (all panels collapsed to headers)", () => {
    expect(loadPanelsLayout(KEY, IDS).activePanel).toBeNull();
  });

  it("roundtrips the active panel through localStorage", () => {
    const layout = defaultPanelsLayout(IDS);
    savePanelsLayout(KEY, { ...layout, activePanel: "search" });
    expect(loadPanelsLayout(KEY, IDS).activePanel).toBe("search");
  });

  it("falls back to null for an unknown panel id", () => {
    const layout = defaultPanelsLayout(IDS);
    savePanelsLayout(KEY, { ...layout, activePanel: "nope" });
    expect(loadPanelsLayout(KEY, IDS).activePanel).toBeNull();
  });
});
