import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingScriptBreadcrumb from "./script-breadcrumb.component";
import type { BreadcrumbOutlineEntry } from "./script-breadcrumb.lib";

// Title(0) > Act I(1) > Scene 1(2) > Scene 2(2) > Act II(1) > Scene 3(2)
const linesOrder = ["t", "a1", "s1", "l1", "l2", "s2", "l3", "a2", "s3", "l4"];
const outline: BreadcrumbOutlineEntry[] = [
  { lineId: "t", heading: "Othello", headingLevel: 0 },
  { lineId: "a1", heading: "Act I", headingLevel: 1 },
  { lineId: "s1", heading: "Scene 1", headingLevel: 2 },
  { lineId: "s2", heading: "Scene 2", headingLevel: 2 },
  { lineId: "a2", heading: "Act II", headingLevel: 1 },
  { lineId: "s3", heading: "Scene 3", headingLevel: 2 },
];

function renderBreadcrumb(overrides: Record<string, unknown> = {}) {
  const props = {
    outline,
    linesOrder,
    currentLineId: "l2",
    onSelect: vi.fn(),
    ...overrides,
  };
  render(<BlockingScriptBreadcrumb {...props} />);
  return props;
}

describe("BlockingScriptBreadcrumb (#312)", () => {
  afterEach(() => cleanup());

  it("shows the ancestor-heading chain of the current line, title skipped", () => {
    renderBreadcrumb({ currentLineId: "l2" });
    expect(screen.getByRole("button", { name: "Script position" }).textContent).toContain(
      "Act I › Scene 1",
    );
    renderBreadcrumb({ currentLineId: "l4" });
    expect(screen.getAllByRole("button", { name: "Script position" })[1].textContent).toContain(
      "Act II › Scene 3",
    );
  });

  it("shows the empty placeholder when no non-title heading is above the line", () => {
    renderBreadcrumb({ currentLineId: null });
    expect(screen.getByRole("button", { name: "Script position" }).textContent).toContain(
      "Top of script",
    );
  });

  it("uses a small UI font instead of the script's heading fonts (issue 325)", () => {
    renderBreadcrumb({ currentLineId: "l2" });
    // crumb segments carry no heading-font/depth classes anymore
    expect(screen.getByText("Act I").className).not.toContain("headingFont");
    expect(screen.getByText("Act I").className).not.toContain("depth");
    expect(screen.getByText("Scene 1").className).not.toContain("depth");
    // the dropdown keeps the outline hierarchy through indentation
    fireEvent.click(screen.getByRole("button", { name: "Script position" }));
    // paddingLeft = 6 + headingLevel * 14
    expect(screen.getByRole("button", { name: "Act I" }).style.paddingLeft).toBe("20px");
    expect(screen.getByRole("button", { name: "Scene 3" }).style.paddingLeft).toBe("34px");
  });

  it("opens a custom dropdown with the full outline on click and seeks on select", () => {
    const props = renderBreadcrumb({ currentLineId: "l2" });
    const bar = screen.getByRole("button", { name: "Script position" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bar);
    expect(bar.getAttribute("aria-expanded")).toBe("true");
    // dropdown lists every non-title heading, indented by level (the root
    // title heading is skipped)
    const list = screen.getByRole("list", { name: "Outline" });
    expect(list.textContent).not.toContain("Othello");
    expect(screen.queryByRole("button", { name: "Othello" })).toBeNull();
    expect(screen.getByRole("button", { name: "Act I" }).style.paddingLeft).toBe("20px");
    expect(screen.getByRole("button", { name: "Scene 3" }).style.paddingLeft).toBe("34px");
    // the current heading (Scene 1) is marked selected
    const selected = screen.getByRole("button", { name: "Scene 1" });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    // selecting another header seeks to it and closes the dropdown
    fireEvent.click(screen.getByRole("button", { name: "Act II" }));
    expect(props.onSelect).toHaveBeenCalledWith("a2");
    expect(bar.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the dropdown on Escape and on outside mousedown", () => {
    renderBreadcrumb();
    const bar = screen.getByRole("button", { name: "Script position" });
    fireEvent.click(bar);
    expect(bar.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bar);
    fireEvent.mouseDown(document.body);
    expect(bar.getAttribute("aria-expanded")).toBe("false");
  });
});
