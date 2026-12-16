import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Script from "./script.component";
import type { ScriptContext } from "./script.context";

function mockContext(): ScriptContext {
  return {
    lastModifiedDate: new Date(0),
    remoteLastModifiedDate: new Date(0),
    lines: new Map([
      ["l1", { id: "l1", type: "chartext", lastModifiedDate: new Date(0) }],
      ["l2", { id: "l2", type: "chartext", lastModifiedDate: new Date(0) }],
    ]),
    lineContents: new Map([
      [
        "l1",
        {
          lineType: "chartext",
          text: "Bonjour monsieur.",
          characters: ["c1"],
          type: "saved_version",
        },
      ],
      [
        "l2",
        { lineType: "chartext", text: "Au revoir.", characters: ["c2"], type: "saved_version" },
      ],
    ]),
    lineToContents: new Map(),
    linesOrder: ["l1", "l2"],
    characters: { c1: "DORANTE", c2: "CLÉON" },
    outline: [],
    dispatch: vi.fn(),
  } as unknown as ScriptContext;
}

describe("Script current-line / seek props (blocking page)", () => {
  afterEach(() => cleanup());

  it("highlights currentLineId and clicking a line calls onLineSeek", () => {
    const onLineSeek = vi.fn();
    const { container } = render(
      <Script
        scriptContext={mockContext()}
        isEditable={false}
        currentLineId="l1"
        onLineSeek={onLineSeek}
      />,
    );
    const current = container.querySelector("#script-line-l1");
    const other = container.querySelector("#script-line-l2");
    expect(current?.className).toContain("current");
    expect(other?.className).not.toContain("current");
    fireEvent.click(other!);
    expect(onLineSeek).toHaveBeenCalledWith("l2");
    fireEvent.click(current!);
    expect(onLineSeek).toHaveBeenCalledWith("l1");
  });

  it("does NOT highlight currentLineId on the Script page (no onLineSeek): the accent outline is blocking-only (#312)", () => {
    const { container } = render(
      <Script scriptContext={mockContext()} isEditable={false} currentLineId="l1" />,
    );
    // currentLineId still drives the breadcrumb overlay, but the line itself
    // must not get the .current outline on the Script page
    expect(container.querySelector("#script-line-l1")?.className).not.toContain("current");
    expect(screen.getByRole("button", { name: "Script position" })).toBeTruthy();
  });

  it("highlightCurrentLine applies the .current outline even without onLineSeek (memorization, #326)", () => {
    const { container } = render(
      <Script
        scriptContext={mockContext()}
        isEditable={false}
        currentLineId="l1"
        highlightCurrentLine={true}
      />,
    );
    expect(container.querySelector("#script-line-l1")?.className).toContain("current");
    expect(container.querySelector("#script-line-l2")?.className).not.toContain("current");
  });

  it("renders without throwing when a line has no resolvable content (#275)", () => {
    const ctx = mockContext();
    // orphan line: in linesOrder/lines but with no draft and no version content
    ctx.lines.set("orphan", { id: "orphan", type: "heading", lastModifiedDate: new Date(0) });
    ctx.linesOrder = [...ctx.linesOrder, "orphan"];
    ctx.lineToContents.set("orphan", { versions: ["orphan-content"], sharedDrafts: [] });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<Script scriptContext={ctx} isEditable={false} />);
    expect(container.querySelector("#script-line-l1")).toBeTruthy();
    expect(container.querySelector("#script-line-orphan")).toBeNull(); // skipped, not crashed
    const throws = err.mock.calls.filter((a) =>
      a.some((x) => typeof x === "string" && x.includes("No line content found")),
    );
    expect(throws).toEqual([]);
    err.mockRestore();
  });

  it("without the props, lines are neither highlighted nor seekable", () => {
    const { container } = render(<Script scriptContext={mockContext()} isEditable={false} />);
    expect(container.querySelector("#script-line-l1")?.className).not.toContain("current");
    expect(screen.getByText("Bonjour monsieur.")).toBeTruthy();
  });

  it("readProgress highlights ONLY the current word of the current line (#269)", () => {
    const { container } = render(
      <Script
        scriptContext={mockContext()}
        isEditable={false}
        currentLineId="l1"
        readProgress={0.75}
      />,
    );
    const current = container.querySelector("#script-line-l1")!;
    const other = container.querySelector("#script-line-l2")!;
    // "Bonjour monsieur." at progress 0.75 -> word index 1 -> only "monsieur." wrapped
    const spans = current.querySelectorAll('span[class*="wordRead"]');
    expect(spans).toHaveLength(1);
    expect(spans[0].textContent).toBe("monsieur.");
    // the non-current line gets no word highlight
    expect(other.querySelectorAll('span[class*="wordRead"]')).toHaveLength(0);
  });

  it("readProgress 0 highlights no word; no readProgress -> plain text (#269)", () => {
    const { container, rerender } = render(
      <Script
        scriptContext={mockContext()}
        isEditable={false}
        currentLineId="l1"
        readProgress={0}
      />,
    );
    expect(
      container.querySelector("#script-line-l1")!.querySelectorAll('span[class*="wordRead"]'),
    ).toHaveLength(0);
    rerender(<Script scriptContext={mockContext()} isEditable={false} currentLineId="l1" />);
    expect(
      container.querySelector("#script-line-l1")!.querySelectorAll('span[class*="wordRead"]'),
    ).toHaveLength(0);
  });
});

describe("Script placeholder gap (#314)", () => {
  afterEach(() => cleanup());

  it("editable mode renders a placeholder between lines and at the end (3 for 2 lines)", () => {
    const { container } = render(<Script scriptContext={mockContext()} isEditable={true} />);
    expect(container.querySelectorAll('[class*="lineToBeContainer"]')).toHaveLength(3);
    expect(container.querySelectorAll('[class*="lineToBeSpacer"]')).toHaveLength(0);
  });

  it("non-editable views (Blocking page) keep the placeholder gap as spacers", () => {
    const { container } = render(<Script scriptContext={mockContext()} isEditable={false} />);
    expect(container.querySelectorAll('[class*="lineToBeContainer"]')).toHaveLength(0);
    // same positions as in edit mode: before each of the 2 lines + at the end
    expect(container.querySelectorAll('[class*="lineToBeSpacer"]')).toHaveLength(3);
  });
});

describe("Script adjacent placeholders while editing (#314)", () => {
  afterEach(() => cleanup());

  it("focusing a line puts the adjacent placeholders in the hover state", () => {
    const { container } = render(<Script scriptContext={mockContext()} isEditable={true} />);
    const placeholders = () =>
      Array.from(container.querySelectorAll('[class*="lineToBeContainer"]')) as HTMLElement[];
    expect(placeholders().every((p) => !p.className.includes("adjacentEditing"))).toBe(true);
    // focus line l1 -> placeholders at pos 0 (before l1) and pos 1 (before l2) react
    const text = container.querySelector("#script-line-l1 [class*='repliqueText']") as HTMLElement;
    fireEvent.focus(text);
    const states = placeholders().map((p) => p.className.includes("adjacentEditing"));
    expect(states).toEqual([true, true, false]);
  });
});
