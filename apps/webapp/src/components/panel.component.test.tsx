import { describe, it, expect, vi, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Panel from "./panel.component";

describe("Panel collapse support (#253)", () => {
  afterEach(() => cleanup());

  it("with onToggleCollapsed, the cross toggles collapse and hides content", () => {
    const onToggleCollapsed = vi.fn();
    const { rerender } = render(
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
    fireEvent.click(screen.getByRole("button", { name: "Collapse panel" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Expand panel" }));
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
