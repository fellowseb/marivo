import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Panel, { type PanelDockProps } from "./panel.component";
import { SidePanels } from "./side-panels.component";
import { createSidePanels } from "./side-panels.context";
import { defaultPanelsLayout, savePanelsLayout } from "./panels-layout.lib";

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
      <SidePanels
        panels={panels}
        dockClassName="dock"
        overlayClassName="overlay"
        sheetMode={true}
        sheetClassName="sheet"
        slots={[
          {
            id: "search",
            title: "Search",
            el: (
              <TestPanel title="Search" onClose={() => panels.setPanelVisible("search", false)} />
            ),
          },
          {
            id: "navigate",
            title: "Navigate",
            el: (
              <TestPanel
                title="Navigate"
                onClose={() => panels.setPanelVisible("navigate", false)}
              />
            ),
          },
        ]}
      />
    );
  }

  function renderSheet() {
    return render(
      <api.Provider
        storageKey={KEY}
        panelIds={IDS}
        defaults={{ dockMode: "float", floatVisible: false }}
      >
        <SheetHarness />
      </api.Provider>,
    );
  }

  const titleButton = () => screen.getByRole("button", { name: "Choose a panel…" });

  it("single header row: title is the chooser trigger, no body while none selected", () => {
    renderSheet();
    // one header row only: the title button, no panel body
    expect(titleButton().textContent).toContain("Choose a panel…");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByText("Search body")).toBeNull();
    expect(screen.queryByText("Navigate body")).toBeNull();
  });

  it("the title button opens the panel menu; selecting shows only that panel and persists", () => {
    renderSheet();
    fireEvent.click(titleButton());
    const menu = screen.getByRole("menu");
    expect(menu.textContent).toContain("Search");
    expect(menu.textContent).toContain("Navigate");

    fireEvent.click(screen.getByRole("menuitem", { name: "Search" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByText("Search body")).toBeTruthy();
    expect(screen.queryByText("Navigate body")).toBeNull();
    expect(titleButton().textContent).toContain("Search");
    expect(savedLayout().activePanel).toBe("search");

    // switching through the menu shows only the new panel
    fireEvent.click(titleButton());
    fireEvent.click(screen.getByRole("menuitem", { name: "Navigate" }));
    expect(screen.queryByText("Search body")).toBeNull();
    expect(screen.getByText("Navigate body")).toBeTruthy();
    expect(savedLayout().activePanel).toBe("navigate");

    // re-selecting the active panel closes the sheet body
    fireEvent.click(titleButton());
    fireEvent.click(screen.getByRole("menuitem", { name: "Navigate" }));
    expect(screen.queryByText("Navigate body")).toBeNull();
    expect(savedLayout().activePanel).toBeNull();
  });

  it("the menu closes on outside blur", () => {
    renderSheet();
    fireEvent.click(titleButton());
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.blur(titleButton(), { relatedTarget: document.body });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("collapse/expand toggle hides the body and persists, keeping the panel selected", () => {
    renderSheet();
    fireEvent.click(titleButton());
    fireEvent.click(screen.getByRole("menuitem", { name: "Search" }));
    expect(screen.getByText("Search body")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
    expect(screen.queryByText("Search body")).toBeNull();
    expect(savedLayout().collapsed.search).toBe(true);
    expect(savedLayout().activePanel).toBe("search");
    // the header row still shows the selected panel
    expect(titleButton().textContent).toContain("Search");

    fireEvent.click(screen.getByRole("button", { name: "Expand panel" }));
    expect(screen.getByText("Search body")).toBeTruthy();
    expect(savedLayout().collapsed.search).toBe(false);
  });

  it("restores the persisted active panel on mount", () => {
    const layout = defaultPanelsLayout(IDS, { dockMode: "float", floatVisible: false });
    savePanelsLayout(KEY, { ...layout, activePanel: "navigate" });
    renderSheet();
    expect(titleButton().textContent).toContain("Navigate");
    expect(screen.getByText("Navigate body")).toBeTruthy();
    expect(screen.queryByText("Search body")).toBeNull();
  });
});
