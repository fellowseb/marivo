import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ToolbarExclusiveGroup from "./toolbar-exclusive-group.component";

const options = [
  { id: "left", label: "Dock panels left", icon: "layoutLeft" as const, onAction: vi.fn() },
  { id: "right", label: "Dock panels right", icon: "layoutRight" as const, onAction: vi.fn() },
  { id: "float", label: "Float panels", icon: "layoutFloat" as const, onAction: vi.fn() },
];

describe("ToolbarExclusiveGroup", () => {
  afterEach(() => cleanup());

  it("renders icon-only options in a labelled group with exactly one active", () => {
    render(<ToolbarExclusiveGroup label="Panels layout" activeId="right" options={options} />);
    const group = screen.getByRole("group", { name: "Panels layout" });
    for (const o of options) {
      const btn = screen.getByRole("button", { name: o.label });
      expect(group.contains(btn)).toBe(true);
      expect(btn.textContent?.trim()).toBe(""); // icon-only
      expect(btn.getAttribute("aria-pressed")).toBe(o.id === "right" ? "true" : "false");
    }
  });

  it("clicking an option fires its action", () => {
    render(<ToolbarExclusiveGroup label="Panels layout" activeId="right" options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "Float panels" }));
    expect(options[2].onAction).toHaveBeenCalledTimes(1);
    expect(options[1].onAction).not.toHaveBeenCalled();
  });
});
