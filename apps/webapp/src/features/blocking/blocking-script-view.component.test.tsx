import { describe, it, expect, vi, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BlockingScriptView, {
  type BlockingScriptViewHandle,
  type ScriptViewLine,
} from "./blocking-script-view.component";

const LINES: ScriptViewLine[] = [
  { id: "h1", type: "heading1", text: "ACTE I", speaker: null, headingLevel: 1 },
  {
    id: "l1",
    type: "chartext",
    text: "Bonjour, monsieur.",
    speaker: "DORANTE",
    headingLevel: null,
  },
  { id: "l2", type: "chartext", text: "Bonjour.", speaker: "CLÉON", headingLevel: null },
  { id: "d1", type: "didascalie", text: "Il se lève.", speaker: null, headingLevel: null },
];

/**
 * jsdom reports offsetTop/clientHeight as 0; the scroll logic needs real
 * geometry, so we pin it per element.
 */
function pinGeometry(scroller: HTMLElement, tops: Record<string, number>, clientHeight = 300) {
  Object.defineProperty(scroller, "clientHeight", { value: clientHeight, configurable: true });
  for (const [id, top] of Object.entries(tops)) {
    const el = scroller.querySelector<HTMLElement>(`[data-line-id="${id}"]`);
    if (el) Object.defineProperty(el, "offsetTop", { value: top, configurable: true });
  }
}

function renderView(overrides: Partial<Parameters<typeof BlockingScriptView>[0]> = {}) {
  const ref = createRef<BlockingScriptViewHandle>();
  const scrollRef = createRef<HTMLDivElement>();
  const props = {
    lines: LINES,
    currentLineId: "l1" as string | null,
    onSeekLine: vi.fn(),
    onScrollSeek: vi.fn(),
    scrollRef,
    ...overrides,
  };
  const utils = render(<BlockingScriptView ref={ref} {...props} />);
  const scroller = screen.getByLabelText("Script");
  return { ref, scrollRef, scroller, props, ...utils };
}

describe("BlockingScriptView (#251)", () => {
  afterEach(() => cleanup());

  it("renders all lines with their speaker and marks the current line", () => {
    const { container } = renderView();
    expect(screen.getByText("ACTE I")).toBeTruthy();
    expect(screen.getByText("Bonjour, monsieur.")).toBeTruthy();
    expect(screen.getByText("DORANTE")).toBeTruthy();
    const current = container.querySelector('[data-line-id="l1"]');
    expect(current?.className).toContain("current");
    const other = container.querySelector('[data-line-id="l2"]');
    expect(other?.className).not.toContain("current");
  });

  it("clicking a line seeks it", () => {
    const { props } = renderView();
    fireEvent.click(screen.getByText("Bonjour."));
    expect(props.onSeekLine).toHaveBeenCalledWith("l2");
  });

  it("pressing Enter on a line seeks it", () => {
    const { props, container } = renderView();
    const el = container.querySelector('[data-line-id="d1"]')!;
    fireEvent.keyDown(el, { key: "Enter" });
    expect(props.onSeekLine).toHaveBeenCalledWith("d1");
  });

  it("scroll seeks the line closest to the read-line marker (1/3 of the viewport)", () => {
    const { props, scroller } = renderView();
    // marker at scrollTop + clientHeight/3; clientHeight pinned to 300
    pinGeometry(scroller, { h1: 0, l1: 300, l2: 600, d1: 900 });
    scroller.scrollTop = 500; // marker at 600 -> l2
    fireEvent.scroll(scroller);
    expect(props.onScrollSeek).toHaveBeenCalledWith("l2");
    scroller.scrollTop = 50; // marker at 150 -> l1 (300) is closest? h1 at 0 dist 150, l1 at 300 dist 150 -> tie, first wins
    fireEvent.scroll(scroller);
    expect(props.onScrollSeek).toHaveBeenLastCalledWith("h1");
  });

  it("scrollToLine scrolls the line onto the marker and suppresses the resulting scroll-seek", async () => {
    const { ref, props, scroller } = renderView();
    pinGeometry(scroller, { h1: 0, l1: 300, l2: 600, d1: 900 });
    ref.current!.scrollToLine("l2");
    // line top 600 - clientHeight/3 (100) = 500
    expect(scroller.scrollTop).toBe(500);
    // the scroll event caused by the programmatic scroll must NOT seek
    fireEvent.scroll(scroller);
    expect(props.onScrollSeek).not.toHaveBeenCalled();
    // after the suppression flag is cleared (next frame), scrolling seeks again
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    scroller.scrollTop = 0; // marker at 100 -> h1 (0) vs l1 (300): h1 closer
    fireEvent.scroll(scroller);
    expect(props.onScrollSeek).toHaveBeenCalledWith("h1");
  });
});
