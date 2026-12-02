import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HorizontalTabs from "./tabs-horizontal.component";

const tabs = [
  { name: "First", ContentComponent: <div>first content</div> },
  { name: "Second", ContentComponent: <div>second content</div> },
];

describe("HorizontalTabs", () => {
  afterEach(() => cleanup());

  it("renders the tab strip on the left with the active tab's content", () => {
    render(<HorizontalTabs tabs={tabs} />);
    const tablist = screen.getByRole("tablist");
    // tabs are buttons inside the strip, content in the panel
    expect(within(tablist).getAllByRole("tab")).toHaveLength(2);
    expect(screen.getByRole("tab", { name: "First", selected: true })).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toBe("first content");
  });

  it("switches content on tab click and reports onTabChange", () => {
    const onTabChange = vi.fn();
    render(<HorizontalTabs tabs={tabs} onTabChange={onTabChange} />);
    fireEvent.click(screen.getByRole("tab", { name: "Second" }));
    expect(onTabChange).toHaveBeenCalledWith(1);
    expect(screen.getByRole("tab", { name: "Second", selected: true })).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toBe("second content");
  });

  it("honours the initial activeTab prop", () => {
    render(<HorizontalTabs tabs={tabs} activeTab={1} />);
    expect(screen.getByRole("tab", { name: "Second", selected: true })).toBeTruthy();
    expect(screen.getByRole("tabpanel").textContent).toBe("second content");
  });
});
