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
      ["l1", { lineType: "chartext", text: "Bonjour.", characters: ["c1"], type: "saved_version" }],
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

  it("without the props, lines are neither highlighted nor seekable", () => {
    const { container } = render(<Script scriptContext={mockContext()} isEditable={false} />);
    expect(container.querySelector("#script-line-l1")?.className).not.toContain("current");
    expect(screen.getByText("Bonjour.")).toBeTruthy();
  });

  it("readProgress highlights the words read on the current line only (#269)", () => {
    const { container } = render(
      <Script
        scriptContext={mockContext()}
        isEditable={false}
        currentLineId="l1"
        readProgress={1}
      />,
    );
    const current = container.querySelector("#script-line-l1")!;
    const other = container.querySelector("#script-line-l2")!;
    // "Bonjour." is a single word: fully read at progress 1 -> wrapped in a span
    const spans = current.querySelectorAll('span[class*="wordRead"]');
    expect(spans).toHaveLength(1);
    expect(spans[0].textContent).toBe("Bonjour.");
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
