import { describe, it, expect, vi, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Panel from "./panel.component";

describe("Panel collapse support (#253)", () => {
  afterEach(() => cleanup());

  it("docked mode: no cross, header click toggles collapse, triangle shows state", () => {
    const onToggleCollapsed = vi.fn();
    const { container, rerender } = render(
      <Panel
        title="Playback"
        icon="navigate"
        onToggleCollapsed={onToggleCollapsed}
        collapsed={false}
        collapseLabel="Collapse panel"
        expandLabel="Expand panel"
      >
        <div>panel body</div>
      </Panel>,
    );
    expect(screen.getByText("panel body")).toBeTruthy();
    // no cross <button> in docked mode (the header div is the toggle)
    expect(container.querySelectorAll("button").length).toBe(0);
    // expanded: triangle points up
    const header = container.querySelector('[class*="header"]')!;
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[class*="triangleUp"]')).toBeTruthy();
    fireEvent.click(header);
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
    rerender(
      <Panel
        title="Playback"
        icon="navigate"
        onToggleCollapsed={onToggleCollapsed}
        collapsed={true}
        collapseLabel="Collapse panel"
        expandLabel="Expand panel"
      >
        <div>panel body</div>
      </Panel>,
    );
    expect(screen.queryByText("panel body")).toBeNull();
    // collapsed: triangle points down (no rotation)
    expect(container.querySelector('[class*="triangleUp"]')).toBeNull();
    expect(container.querySelector('[class*="collapseTriangle"]')).toBeTruthy();
    fireEvent.click(header);
    expect(onToggleCollapsed).toHaveBeenCalledTimes(2);
  });

  it("passes headerRef to the header and marks it as drag handle (floating mode)", () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <Panel title="Playback" icon="navigate" headerRef={ref} onClose={() => {}}>
        <div>body</div>
      </Panel>,
    );
    expect(ref.current).toBeTruthy();
    expect(ref.current?.className).toContain("dragHandle");
    expect(container.querySelector('[class*="dragHandle"]')).toBe(ref.current);
  });

  it("without onToggleCollapsed, the cross calls onClose (floating mode)", () => {
    const onClose = vi.fn();
    render(
      <Panel title="Playback" icon="navigate" onClose={onClose} closeLabel="Close panel">
        <div>panel body</div>
      </Panel>,
    );
    expect(screen.getByText("panel body")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
