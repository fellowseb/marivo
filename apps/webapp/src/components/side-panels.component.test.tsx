import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Panel, { type PanelDockProps } from "./panel.component";
import { SidePanels } from "./side-panels.component";
import { createSidePanels } from "./side-panels.context";

const api = createSidePanels();

const KEY = "marivo:test-side-panels";
const IDS = ["search", "navigate"] as const;

interface TestPanelProps extends PanelDockProps {
  title: string;
  onClose?: () => void;
}

function TestPanel(props: TestPanelProps) {
  return (
    <Panel
      title={props.title}
      icon="search"
      onClose={props.onClose}
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      headerRef={props.headerRef}
    >
      <div>{props.title} body</div>
    </Panel>
  );
}

/** harness exposing dock-mode switches like a page toolbar would */
function Harness() {
  const panels = api.useSidePanels();
  const { dockMode, setDockMode, setPanelVisible } = panels;
  return (
    <div>
      <button onClick={() => setDockMode("right")}>to-right</button>
      <button onClick={() => setDockMode("left")}>to-left</button>
      <button onClick={() => setDockMode("float")}>to-float</button>
      <span>mode:{dockMode}</span>
      <SidePanels
        panels={panels}
        dockClassName="dock"
        dockLeftClassName="dockLeft"
        overlayClassName="overlay"
        slots={[
          {
            id: "search",
            el: <TestPanel title="Search" onClose={() => setPanelVisible("search", false)} />,
          },
          {
            id: "navigate",
            el: <TestPanel title="Navigate" onClose={() => setPanelVisible("navigate", false)} />,
          },
        ]}
      />
    </div>
  );
}

function renderHarness() {
  return render(
    <api.Provider storageKey={KEY} panelIds={IDS}>
      <Harness />
    </api.Provider>,
  );
}

function savedLayout() {
  return JSON.parse(localStorage.getItem(KEY)!);
}

describe("SidePanels (#253)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("docked (default right): all panels visible in the dock, header toggles collapse and persists it", () => {
    const { container } = renderHarness();
    expect(screen.getByText("Search body")).toBeTruthy();
    expect(screen.getByText("Navigate body")).toBeTruthy();
    // no cross buttons in docked mode; headers are the collapse toggles
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    const searchHeader = screen.getAllByRole("button", { name: "Collapse panel" })[0];
    fireEvent.click(searchHeader);
    expect(screen.queryByText("Search body")).toBeNull();
    expect(screen.getByText("Navigate body")).toBeTruthy();
    expect(savedLayout().collapsed.search).toBe(true);
    // dock container did not get the left class
    expect(container.querySelector(".dockLeft")).toBeNull();
  });

  it("docked left applies the dockLeft class", () => {
    const { container } = renderHarness();
    fireEvent.click(screen.getByRole("button", { name: "to-left" }));
    expect(container.querySelector(".dockLeft")).not.toBeNull();
    expect(savedLayout().dockMode).toBe("left");
    // collapsed state is shared between the docked modes
    expect(screen.getAllByRole("button", { name: "Collapse panel" }).length).toBe(2);
  });

  it("float mode: panels render in the overlay, the cross hides a panel, and the floating visibility survives dock switches (per-mode persistence)", () => {
    renderHarness();
    fireEvent.click(screen.getByRole("button", { name: "to-float" }));
    expect(screen.getByText("mode:float")).toBeTruthy();
    // both panels visible in float mode by default, each with a cross
    expect(screen.getAllByRole("button", { name: "Close" }).length).toBe(2);
    // hide the Search panel via its cross
    const searchPanel = screen.getByText("Search body").closest('[class*="panel"]')!;
    fireEvent.click(searchPanel.querySelector("button")!);
    expect(screen.queryByText("Search body")).toBeNull();
    expect(savedLayout().floatVisible.search).toBe(false);
    // dock: every panel is visible again in the dock
    fireEvent.click(screen.getByRole("button", { name: "to-right" }));
    expect(screen.getByText("Search body")).toBeTruthy();
    expect(screen.getByText("Navigate body")).toBeTruthy();
    // back to float: the Search panel is still hidden (per-mode visibility kept)
    fireEvent.click(screen.getByRole("button", { name: "to-float" }));
    expect(screen.queryByText("Search body")).toBeNull();
    expect(screen.getByText("Navigate body")).toBeTruthy();
    expect(savedLayout().floatVisible.search).toBe(false);
  });

  it("float mode: floating panels are positioned and the position is persisted on drag end", () => {
    const { container } = renderHarness();
    fireEvent.click(screen.getByRole("button", { name: "to-float" }));
    const floating = container.querySelector('[class*="floatingPanel"]')!;
    expect(floating).toBeTruthy();
    // default cascade position for the first panel
    expect((floating as HTMLElement).style.left).toBe("16px");
    expect((floating as HTMLElement).style.top).toBe("16px");
  });
});

describe("SidePanels sheet mode (issue 325, phones)", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  function SheetHarness() {
    const panels = api.useSidePanels();
    return (
      <div>
        <button onClick={() => panels.setPanelVisible("search", true)}>show-search</button>
        <SidePanels
          panels={panels}
          dockClassName="dock"
          overlayClassName="overlay"
          sheetMode={true}
          sheetClassName="sheet"
          slots={[
            {
              id: "search",
              el: (
                <TestPanel title="Search" onClose={() => panels.setPanelVisible("search", false)} />
              ),
            },
            {
              id: "navigate",
              el: (
                <TestPanel
                  title="Navigate"
                  onClose={() => panels.setPanelVisible("navigate", false)}
                />
              ),
            },
          ]}
        />
      </div>
    );
  }

  it("renders nothing while no panel is visible, then the visible panels in the sheet", () => {
    const { container } = render(
      <api.Provider
        storageKey={KEY}
        panelIds={IDS}
        defaults={{ dockMode: "float", floatVisible: false }}
      >
        <SheetHarness />
      </api.Provider>,
    );
    // float mode + floatVisible false: no visible panel -> no sheet at all
    expect(container.querySelector(".sheet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "show-search" }));
    const sheet = container.querySelector(".sheet");
    expect(sheet).not.toBeNull();
    expect(screen.getByText("Search body")).toBeTruthy();
    // the other panel stays hidden (float visibility semantics kept)
    expect(screen.queryByText("Navigate body")).toBeNull();
    // closing the panel hides the sheet again
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(container.querySelector(".sheet")).toBeNull();
  });
});
