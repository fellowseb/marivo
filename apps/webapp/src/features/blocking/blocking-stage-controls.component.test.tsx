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
      simplifiedView: false,
      onToggleSimplifiedView: vi.fn(),
      onChangeFloorplan: vi.fn(),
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
    renderControls({ onChangeFloorplan: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    expect(screen.getByRole("menuitemcheckbox", { name: /Snap to grid/ })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Change floorplan" })).toBeNull();
  });
});

describe("BlockingStageControls 2D/3D toggle (#330 phase 4)", () => {
  afterEach(() => cleanup());

  function renderControls(overrides: Partial<Parameters<typeof BlockingStageControls>[0]> = {}) {
    const props = {
      snapEnabled: true,
      onToggleSnap: vi.fn(),
      showGrid: true,
      onToggleShowGrid: vi.fn(),
      simplifiedView: false,
      onToggleSimplifiedView: vi.fn(),
      ...overrides,
    };
    render(<BlockingStageControls {...props} />);
    return props;
  }

  it("shows a dedicated toggle button and fires the handler", () => {
    const props = renderControls({ view3d: false, onToggleView3d: vi.fn() });
    // action-oriented label: in 2D mode the button offers the 3D view
    const toggle = screen.getByRole("button", { name: "Isometric 3D view" });
    fireEvent.click(toggle);
    expect(props.onToggleView3d).toHaveBeenCalledTimes(1);
    // the cog menu no longer carries the 3D entry
    fireEvent.click(screen.getByRole("button", { name: "Stage controls" }));
    expect(screen.queryByRole("menuitemcheckbox", { name: "Isometric 3D view" })).toBeNull();
  });

  it("offers the 2D view while the 3D view is active", () => {
    renderControls({ view3d: true, onToggleView3d: vi.fn() });
    expect(screen.getByRole("button", { name: "2D view" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Isometric 3D view" })).toBeNull();
  });

  it("hides the toggle when no handler is provided (read-only)", () => {
    renderControls();
    expect(screen.queryByRole("button", { name: "Isometric 3D view" })).toBeNull();
    expect(screen.queryByRole("button", { name: "2D view" })).toBeNull();
  });

  it("shows the flip button only in 3D mode with a handler", () => {
    renderControls({ view3d: false, onToggleView3d: vi.fn(), onFlipView: vi.fn() });
    expect(screen.queryByRole("button", { name: "View from the left" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View from the right" })).toBeNull();
  });

  it("hides the flip button in 3D mode without a handler", () => {
    renderControls({ view3d: true, onToggleView3d: vi.fn() });
    expect(screen.queryByRole("button", { name: "View from the left" })).toBeNull();
  });

  it("fires onFlipView and labels the button with the side you switch to", () => {
    const props = renderControls({
      view3d: true,
      onToggleView3d: vi.fn(),
      onFlipView: vi.fn(),
      viewOrientation: 0,
    });
    // default orientation (front-right): the button offers the left side
    fireEvent.click(screen.getByRole("button", { name: "View from the left" }));
    expect(props.onFlipView).toHaveBeenCalledTimes(1);
  });

  it("labels the flip button with the right side when already on the left", () => {
    renderControls({
      view3d: true,
      onToggleView3d: vi.fn(),
      onFlipView: vi.fn(),
      viewOrientation: 90,
    });
    expect(screen.getByRole("button", { name: "View from the right" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View from the left" })).toBeNull();
  });
});
