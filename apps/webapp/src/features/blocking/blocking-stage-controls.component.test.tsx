import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingStageControls from "./blocking-stage-controls.component";

describe("BlockingStageControls (#312)", () => {
  afterEach(() => cleanup());

  function renderControls(overrides: Partial<Parameters<typeof BlockingStageControls>[0]> = {}) {
    const props = {
      snapEnabled: true,
      onToggleSnap: vi.fn(),
      showGrid: true,
      onToggleShowGrid: vi.fn(),
      onChangeFloorplan: vi.fn(),
      onEditFloorplan: vi.fn(),
      ...overrides,
    };
    render(<BlockingStageControls {...props} />);
    return props;
  }

  it("shows only the cog button until clicked, then expands the menu upwards", () => {
    renderControls();
    const cog = screen.getByRole("button", { name: "Stage controls" });
    expect(cog.getAttribute("aria-expanded")).toBe("false");
    expect(cog.className).not.toContain("cogOpen");
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(cog);
    expect(cog.getAttribute("aria-expanded")).toBe("true");
    // shadow/tint state class only while the menu is open
    expect(cog.className).toContain("cogOpen");
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByRole("menuitemcheckbox", { name: "Show grid" })).toBeTruthy();
    expect(screen.getByRole("menuitemcheckbox", { name: /Snap to grid/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Change floorplan" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Edit floorplan" })).toBeTruthy();
  });

  it("the Show grid item reflects and toggles the grid visibility", () => {
    const props = renderControls({ showGrid: true });
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    const showGrid = screen.getByRole("menuitemcheckbox", { name: "Show grid" });
    expect(showGrid.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(showGrid);
    expect(props.onToggleShowGrid).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("the snap item reflects and toggles the snap state without closing the menu", () => {
    const props = renderControls({ snapEnabled: true });
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    const snap = screen.getByRole("menuitemcheckbox", { name: /Snap to grid/ });
    expect(snap.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(snap);
    expect(props.onToggleSnap).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("floorplan actions fire and close the menu", () => {
    const props = renderControls();
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Change floorplan" }));
    expect(props.onChangeFloorplan).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit floorplan" }));
    expect(props.onEditFloorplan).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on outside mousedown and on Escape, dropping the open style", () => {
    renderControls();
    const cog = screen.getByRole("button", { name: "Stage controls" });
    fireEvent.click(cog);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(cog.className).not.toContain("cogOpen");
    fireEvent.click(cog);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(cog.className).not.toContain("cogOpen");
  });

  it("hides the floorplan items in read-only mode (no handlers)", () => {
    renderControls({ onChangeFloorplan: undefined, onEditFloorplan: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    expect(screen.getByRole("menuitemcheckbox", { name: /Snap to grid/ })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Change floorplan" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Edit floorplan" })).toBeNull();
  });
});
