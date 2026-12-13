import { describe, it, expect, vi, afterEach } from "vitest";
import { DEFAULT_SHORTCUTS } from "@marivo/utils";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingTab from "./blocking-tab.component";
import { BlockingTabToolbarContextProvider } from "./blocking-tab-toolbar.context";

const lineContents = new Map([
  [
    "l1",
    { lineType: "chartext", text: "Bonjour, monsieur.", characters: ["c1"], type: "saved_version" },
  ],
  ["h1", { lineType: "heading", text: "SCENE 2", headingLevel: 1, type: "saved_version" }],
  ["l2", { lineType: "chartext", text: "Bonjour.", characters: ["c2"], type: "saved_version" }],
]);

vi.mock("../shortcuts/shortcuts.context", () => ({
  useShortcuts: () => ({
    shortcuts: DEFAULT_SHORTCUTS,
    setShortcut: vi.fn(),
    resetShortcuts: vi.fn(),
  }),
}));

vi.mock("../play-admin/play.context", () => ({
  usePlayContext: () => ({
    dataOr: () => ({ details: { uri: "play-uri" }, permissions: { blockingWrite: true } }),
  }),
}));

// stable object: the tab registers undo/redo in an effect keyed on these
// references, so a fresh object per call would loop forever
const stageMock = vi.hoisted(() => ({
  state: {
    schemaVersion: 1,
    plan: {
      name: "p",
      dimensionsMm: { width: 12000, height: 8000 },
      background: { locked: true, elements: [] },
    },
    elements: [],
    groups: [],
  },
  planName: "p",
  version: 1,
  loading: false,
  canWrite: true,
  saving: false,
  saveError: null,
  selectedId: null,
  setSelectedId: vi.fn(),
  snapEnabled: true,
  toggleSnap: vi.fn(),
  gridMm: 250,
  commit: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: false,
  canRedo: false,
}));

vi.mock("./use-stage-plan", () => ({
  useStagePlan: () => stageMock,
}));

vi.mock("./blocking-visual-preview.component", () => ({
  default: () => <div data-testid="visual-preview" />,
}));
vi.mock("./blocking-stage-editor.component", () => ({
  default: () => <div data-testid="stage-editor" />,
}));
vi.mock("./blocking-stage-viewer.component", () => ({
  default: () => <div>Stage viewer</div>,
}));

vi.mock("../script/script.context", () => ({
  useScriptContext: () => ({
    lastModifiedDate: new Date(0),
    remoteLastModifiedDate: new Date(0),
    lines: new Map([
      ["l1", { id: "l1", type: "chartext", lastModifiedDate: new Date(0) }],
      ["h1", { id: "h1", type: "heading", lastModifiedDate: new Date(0) }],
      ["l2", { id: "l2", type: "chartext", lastModifiedDate: new Date(0) }],
    ]),
    lineContents,
    lineToContents: new Map(),
    linesOrder: ["l1", "h1", "l2"],
    characters: { c1: "DORANTE", c2: "CLÉON" },
    outline: [{ lineId: "h1", heading: "SCENE 2", headingLevel: 1 }],
    dispatch: vi.fn(),
  }),
}));

function renderTab() {
  return render(
    <BlockingTabToolbarContextProvider>
      <BlockingTab />
    </BlockingTabToolbarContextProvider>,
  );
}

describe("Blocking navigate panel (#251)", () => {
  afterEach(() => cleanup());

  it("Navigate panel is shown by default at the top of the panels column", () => {
    renderTab();
    const column = document.querySelector('[class*="panels"]');
    const titles = Array.from(column?.children ?? []).map((p) => p.textContent ?? "");
    // first panel in the column: Navigate (the Playback panel became the
    // timeline playback-settings dialog, #312)
    expect(titles[0]).toContain("Navigate");
  });

  it("selecting a heading in the Navigate panel seeks the playhead (timestamp input)", () => {
    renderTab();
    const ts = screen.getByLabelText("Current timestamp in seconds") as HTMLInputElement;
    expect(ts.value).toBe("0.00");
    // click the outline entry: SCENE 2 maps to the next speaking line (l2)
    // the heading appears both in the left script view and in the panel;
    // the panel item is the last one in DOM order
    fireEvent.click(screen.getAllByText("SCENE 2").at(-1)!);
    // l1 is 2 words (~857ms at 140wpm), so l2 starts after 0s
    expect(ts.value).not.toBe("0.00");
    expect(Number(ts.value)).toBeGreaterThan(0);
  });
});
