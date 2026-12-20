import { describe, it, expect, vi, afterEach } from "vitest";
import { DEFAULT_SHORTCUTS } from "@marivo/utils";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingTab from "./blocking-tab.component";
import { StatusBarProvider } from "../../components/status-bar.context";
import StatusBar from "../../components/status-bar.component";

// mutable so tests can inject orphan lines (no resolvable content)
const mockScript = vi.hoisted(() => ({
  lines: new Map([
    ["l1", { id: "l1", type: "chartext", lastModifiedDate: new Date(0) }],
    ["l2", { id: "l2", type: "chartext", lastModifiedDate: new Date(0) }],
  ]),
  lineContents: new Map([
    [
      "l1",
      {
        lineType: "chartext",
        text: "Bonjour, monsieur.",
        characters: ["c1"],
        type: "saved_version",
      },
    ],
    ["l2", { lineType: "chartext", text: "Bonjour.", characters: ["c2"], type: "saved_version" }],
  ]),
  lineToContents: new Map(),
  linesOrder: ["l1", "l2"],
}));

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

const stageSpies = vi.hoisted(() => ({
  setSelectedId: vi.fn(),
  commit: vi.fn(),
}));
// mutable selectedId so the useStagePlan mock reflects selection changes
const stageState = vi.hoisted(() => ({
  selectedId: null as string | null,
  loading: false,
  noPlan: false,
}));
// props passed to the mocked stage editor, to assert mode-driven gating
const editorProps = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("./use-stage-plan", () => ({
  useStagePlan: () => ({
    state: stageState.noPlan
      ? null
      : {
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
    loading: stageState.loading,
    canWrite: true,
    saving: false,
    saveError: null,
    selectedId: stageState.selectedId,
    setSelectedId: (id: string | null) => {
      stageState.selectedId = id;
      stageSpies.setSelectedId(id);
    },
    snapEnabled: true,
    toggleSnap: vi.fn(),
    gridMm: 250,
    commit: stageSpies.commit,
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: false,
    canRedo: false,
  }),
}));

vi.mock("./blocking-visual-preview.component", () => ({
  default: () => <div data-testid="visual-preview" />,
}));
vi.mock("./blocking-stage-editor.component", () => ({
  default: (props: Record<string, unknown>) => {
    editorProps.push(props);
    return <div data-testid="stage-editor" />;
  },
}));

vi.mock("./blocking-stage-viewer.component", () => ({
  default: () => <div>Stage viewer</div>,
}));

vi.mock("../script/script.context", () => ({
  useScriptContext: () => ({
    lastModifiedDate: new Date(0),
    remoteLastModifiedDate: new Date(0),
    lines: mockScript.lines,
    lineContents: mockScript.lineContents,
    lineToContents: mockScript.lineToContents,
    linesOrder: mockScript.linesOrder,
    characters: { c1: "DORANTE", c2: "CLÉON" },
    outline: [],
    dispatch: vi.fn(),
  }),
}));

describe("BlockingTab layout (issue #215)", () => {
  afterEach(() => cleanup());

  it("renders the v3 layout: speaker above, single script line, inline controls, tracks, stage viewer", () => {
    render(<BlockingTab />);
    // speaker name of the current (first) line, above the strip
    expect(screen.getAllByText("DORANTE").length).toBeGreaterThan(0); // speaker strip + characters list
    // single-line script strip + left script view show the current réplique
    expect(screen.getAllByText("Bonjour, monsieur.").length).toBeGreaterThan(0);
    // inline play/stop/previous/next-line controls, no time slider
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous line" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next line" })).toBeTruthy();
    // current timestamp on its own line in the playback panel, at
    // centisecond precision, editable (#249)
    const ts = screen.getByLabelText("Current timestamp in seconds") as HTMLInputElement;
    expect(ts.value).toBe("0.00");
    // timeline canvas (labels are drawn on the canvas, not in the DOM)
    expect(screen.getByLabelText("Timeline")).toBeTruthy();
    // cues panel is shown by default; with nothing selected, Add is disabled
    expect(screen.getByText("Cues")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add" }) as HTMLButtonElement).disabled).toBe(true);
    // the line-audio cue of the first line is active at t=0, so the list is not empty (#211)
    expect(screen.queryByText("No cue at this timestamp")).toBeNull();
    // stage editor below (mocked play context grants blockingWrite)
    expect(screen.getByTestId("stage-editor")).toBeTruthy();
  });

  it("does not crash on an orphan line with no resolvable content (#275)", () => {
    mockScript.lines.set("l3", { id: "l3", type: "freetext", lastModifiedDate: new Date(0) });
    mockScript.linesOrder.push("l3");
    try {
      render(<BlockingTab />);
      // still renders the playback controls — the lines useMemo survived
      expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
      expect(screen.getAllByText("DORANTE").length).toBeGreaterThan(0);
    } finally {
      mockScript.lines.delete("l3");
      mockScript.linesOrder.pop();
    }
  });

  it("play toggles to pause and stop resets", () => {
    render(<BlockingTab />);
    const play = screen.getByRole("button", { name: "Play" });
    fireEvent.click(play);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });

  it("play advances the playhead and changes the current line/speaker", () => {
    vi.useFakeTimers();
    try {
      render(<BlockingTab />);
      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      // line 1 has 2 words (~857ms at 140wpm); after 1000ms we are on line 2
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getAllByText("Bonjour.").length).toBeGreaterThan(0);
      expect(screen.getAllByText("CLÉON").length).toBeGreaterThan(0); // speaker strip + characters list
    } finally {
      vi.useRealTimers();
      cleanup();
    }
  });

  it("track show/hide filtering is gone: no collapse/expand controls on the timeline (#249)", () => {
    render(<BlockingTab />);
    // (panel collapse toggles are named "Collapse panel"/"Expand panel" and
    // live in the side dock, not on the timeline)
    expect(screen.queryByRole("button", { name: "Collapse", exact: true })).toBeNull();
    expect(screen.queryByRole("button", { name: "Expand", exact: true })).toBeNull();
  });
});

describe("create prop selects the new element (#238)", () => {
  afterEach(() => cleanup());

  it("arms a placement draft, then commits the prop where the plan is clicked (#330)", () => {
    stageSpies.commit.mockClear();
    stageSpies.setSelectedId.mockClear();
    render(<BlockingTab />);
    // merged list (#296): no tabs, the "Add prop" button is directly available
    fireEvent.click(screen.getByRole("button", { name: "Add prop" }));
    fireEvent.change(screen.getByLabelText("Configuration name"), { target: { value: "Chaise" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // the dialog no longer commits: it arms a placement draft on the canvas
    expect(stageSpies.commit).not.toHaveBeenCalled();
    const draft = editorProps[editorProps.length - 1].placementDraft as {
      widthMm: number;
      heightMm: number;
    } | null;
    expect(draft).toBeTruthy();
    expect(draft!.widthMm).toBeGreaterThan(0);
    // clicking the plan places the prop at the snapped point and selects it
    const onPlaceDraft = editorProps[editorProps.length - 1].onPlaceDraft as (
      xMm: number,
      yMm: number,
    ) => void;
    act(() => onPlaceDraft(1230, 2770));
    expect(stageSpies.commit).toHaveBeenCalled();
    const nextState = stageSpies.commit.mock.calls[0][0] as {
      elements: { id: string; kind: string; xMm: number; yMm: number }[];
    };
    const newProp = nextState.elements.find((el) => el.kind === "prop");
    expect(newProp).toBeTruthy();
    expect(newProp).toMatchObject({ xMm: 1250, yMm: 2750 });
    expect(stageSpies.setSelectedId).toHaveBeenCalledWith(newProp!.id);
  });
});

describe("resolution persistence (#249)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("saves the chosen resolution to localStorage and restores it on the next mount", () => {
    render(<BlockingTab />);
    // open the playback settings dialog from the timeline overlay cog (#312)
    fireEvent.click(screen.getByRole("button", { name: "Playback settings" }));
    const select = screen.getByLabelText("Resolution") as HTMLSelectElement;
    expect(select.value).toBe("0.05"); // default zoom
    fireEvent.change(select, { target: { value: "4" } });
    expect(localStorage.getItem("marivo:blocking-resolution")).toBe("4");
    cleanup();
    // next visit: the saved resolution is selected
    render(<BlockingTab />);
    fireEvent.click(screen.getByRole("button", { name: "Playback settings" }));
    expect((screen.getByLabelText("Resolution") as HTMLSelectElement).value).toBe("4");
  });

  it("ignores an unknown saved resolution and falls back to the default", () => {
    localStorage.setItem("marivo:blocking-resolution", "999");
    render(<BlockingTab />);
    fireEvent.click(screen.getByRole("button", { name: "Playback settings" }));
    expect((screen.getByLabelText("Resolution") as HTMLSelectElement).value).toBe("0.05");
  });
});

describe("BlockingTab mode state machine (#293)", () => {
  afterEach(() => cleanup());

  const latestEditorProps = () => editorProps[editorProps.length - 1];

  // the useStagePlan mock's setSelectedId mutates a plain object, so it does
  // not re-render by itself: rerender explicitly to read the new mode
  function selectItem(utils: { rerender: (ui: React.ReactElement) => void }, id: string) {
    act(() => {
      (latestEditorProps().onSelect as (id: string | null) => void)(id);
    });
    utils.rerender(<BlockingTab />);
  }

  it("default mode: items not movable; selecting an item switches to stage-item-selected (items movable)", () => {
    stageState.selectedId = null;
    const utils = render(<BlockingTab />);
    expect(latestEditorProps().itemsMovable).toBe(false);
    selectItem(utils, "el-1");
    expect(stageSpies.setSelectedId).toHaveBeenCalledWith("el-1");
    expect(latestEditorProps().itemsMovable).toBe(true);
  });

  it("ESC goes back to default: clears the stage selection and items become immovable", () => {
    stageState.selectedId = null;
    stageSpies.setSelectedId.mockClear();
    const utils = render(<BlockingTab />);
    selectItem(utils, "el-1");
    expect(latestEditorProps().itemsMovable).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    utils.rerender(<BlockingTab />);
    expect(stageSpies.setSelectedId).toHaveBeenLastCalledWith(null);
    expect(latestEditorProps().itemsMovable).toBe(false);
  });

  it("playback mode locks selection; pause goes back to default and unlocks", () => {
    stageState.selectedId = null;
    stageSpies.setSelectedId.mockClear();
    const utils = render(<BlockingTab />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    // entering playback clears the selection
    expect(stageSpies.setSelectedId).toHaveBeenCalledWith(null);
    stageSpies.setSelectedId.mockClear();
    // while playing, selecting an item is ignored (no state change, no rerender needed)
    act(() => {
      (latestEditorProps().onSelect as (id: string | null) => void)("el-1");
    });
    expect(stageSpies.setSelectedId).not.toHaveBeenCalledWith("el-1");
    // pause → default mode: selection cleared again and allowed afterwards
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(stageSpies.setSelectedId).toHaveBeenLastCalledWith(null);
    selectItem(utils, "el-2");
    expect(stageSpies.setSelectedId).toHaveBeenCalledWith("el-2");
    expect(latestEditorProps().itemsMovable).toBe(true);
  });
});

describe("status bar mode item wiring (#298)", () => {
  afterEach(() => cleanup());

  it("renders under a StatusBarProvider without an update loop; the bar shows the mode item", () => {
    // with the effect depending on the whole context value, this render
    // loops ("Maximum update depth exceeded"); the stable setter dep fixes it
    stageState.selectedId = null;
    render(
      <StatusBarProvider>
        <BlockingTab />
        <StatusBar />
      </StatusBarProvider>,
    );
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Default");
    expect(bar.querySelector('[class*="command"]')).toBeTruthy();
  });
});

describe("Blocking page loading states (#300)", () => {
  afterEach(() => {
    cleanup();
    stageState.loading = false;
    stageState.noPlan = false;
  });

  it("shows a shimmer skeleton (ruler + track rows) on the timeline while the plan loads", () => {
    stageState.loading = true;
    const { container } = render(<BlockingTab />);
    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(1); // the timeline skeleton
    const skeleton = container.querySelector('[class*="timelineSkeleton"]')!;
    expect(skeleton).toBeTruthy();
    // four rows, each with a wide label block and a thin track block (no ruler)
    expect(skeleton.querySelectorAll('[class*="skeletonRow"]')).toHaveLength(4);
    expect(skeleton.querySelectorAll('[class*="block"]')).toHaveLength(8);
    expect(skeleton.querySelectorAll('[class*="skeletonLabel"]')).toHaveLength(4);
    expect(skeleton.querySelector('[class*="skeletonRuler"]')).toBeNull();
    expect(screen.getByTestId("stage-editor")).toBeTruthy(); // canvas still has its plan
  });

  it("shows a large dot loader without text on the stage canvas (no editor) while the plan has no state", () => {
    stageState.noPlan = true;
    const { container } = render(<BlockingTab />);
    expect(screen.queryByTestId("stage-editor")).toBeNull();
    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(1); // the canvas loader
    expect(statuses[0].querySelector('[class*="dots"]')!.children).toHaveLength(3);
    expect(container.querySelector('[class*="large"]')).toBeTruthy();
    // no visible text on the loader
    expect(statuses[0].textContent?.trim()).toBe("");
  });

  it("shows both loaders when the plan is loading and has no state yet", () => {
    stageState.noPlan = true;
    stageState.loading = true;
    render(<BlockingTab />);
    expect(screen.getAllByRole("status")).toHaveLength(2); // skeleton + dot loader
  });
});
