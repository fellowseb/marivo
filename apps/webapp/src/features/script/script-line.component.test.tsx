import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ScriptLine, { ScriptLineToBe } from "./script-line.component";
import type { Line, LineContent, LineInfo } from "./script.models";

const line = {
  id: "l1",
  type: "chartext",
  lastModifiedDate: new Date(0),
} as unknown as Line;
const content = {
  lineType: "chartext",
  text: "Bonjour monsieur.",
  characters: ["c1"],
  type: "saved_version",
} as unknown as LineContent;
const lineInfo = {
  hasDraft: false,
  hasSharedDraft: false,
  hasPreviousVersions: false,
  isNewUnsaved: false,
} as LineInfo;

function maxDepthErrors(err: ReturnType<typeof vi.spyOn>) {
  return err.mock.calls.filter((args) =>
    args.some((a) => typeof a === "string" && a.includes("Maximum update depth exceeded")),
  );
}

describe("ScriptLine render loop (#272)", () => {
  afterEach(() => cleanup());

  it("mounts read-only without 'Maximum update depth exceeded'", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        characters={{ c1: "DORANTE" }}
      />,
    );
    expect(maxDepthErrors(err)).toEqual([]);
    err.mockRestore();
  });

  it("does not throw when the selection has no ranges (#272 CI)", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={true}
        characters={{ c1: "DORANTE" }}
      />,
    );
    const text = container.querySelector('[class*="repliqueText"]') as HTMLElement;
    fireEvent.focus(text);
    // jsdom selection has rangeCount 0: getRangeAt(0) would throw IndexSizeError
    expect(document.getSelection()?.rangeCount ?? 0).toBe(0);
    expect(() =>
      fireEvent.input(text, { target: { textContent: "Bonjour monsieur." } }),
    ).not.toThrow();
    expect(maxDepthErrors(err)).toEqual([]);
    err.mockRestore();
  });

  it("does not loop when focusing and typing in editable mode", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={true}
        characters={{ c1: "DORANTE" }}
      />,
    );
    const text = container.querySelector('[class*="repliqueText"]') as HTMLElement;
    fireEvent.focus(text);
    fireEvent.input(text, { target: { textContent: "Bonjour monsieur." } });
    expect(maxDepthErrors(err)).toEqual([]);
    err.mockRestore();
  });
});

describe("ScriptLine annotations (#310)", () => {
  afterEach(() => cleanup());

  const rangedAnnotation = {
    id: "a1",
    lineId: "l1",
    startChar: 0,
    endChar: 7, // "Bonjour"
    text: "greeting",
    authorId: 1,
    authorName: "author",
    createdDate: new Date("2026-12-10T10:00:00Z"),
  };

  it("shows the far-right indicator on annotated lines and toggles on click", () => {
    const onToggle = vi.fn();
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        characters={{ c1: "DORANTE" }}
        annotations={[rangedAnnotation]}
        annotationsActive={false}
        onToggleAnnotations={onToggle}
      />,
    );
    const indicator = container.querySelector('[class*="annotationsIndicator"]') as HTMLElement;
    expect(indicator).toBeTruthy();
    fireEvent.click(indicator);
    expect(onToggle).toHaveBeenCalledWith("l1");
  });

  it("renders the annotated range in blue via a display:contents span", () => {
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        characters={{ c1: "DORANTE" }}
        annotations={[rangedAnnotation]}
      />,
    );
    const span = container.querySelector('[class*="annotatedText"]');
    expect(span).toBeTruthy();
    expect(span?.getAttribute("style")).toContain("display: contents");
    expect(span?.textContent).toBe("Bonjour");
  });

  it("keeps annotated words blue in the editable tab while the line is not being edited", () => {
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={true}
        characters={{ c1: "DORANTE" }}
        annotations={[rangedAnnotation]}
      />,
    );
    const span = container.querySelector('[class*="annotatedText"]');
    expect(span).toBeTruthy();
    expect(span?.getAttribute("data-annotation-id")).toBe("a1");
    expect(span?.getAttribute("style")).toContain("display: contents");
    expect(span?.textContent).toBe("Bonjour");
  });

  it("hides the blue span while the line is being edited (plain text keeps the caret stable)", () => {
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={true}
        characters={{ c1: "DORANTE" }}
        annotations={[rangedAnnotation]}
      />,
    );
    expect(container.querySelector('[class*="annotatedText"]')).toBeTruthy();
    const text = container.querySelector('[class*="repliqueText"]') as HTMLElement;
    fireEvent.focus(text);
    expect(container.querySelector('[class*="annotatedText"]')).toBeNull();
    expect(text.textContent).toBe("Bonjour monsieur.");
  });

  it("mixed whole-line + words annotations: blue number, no icon, blue words", () => {
    const onToggle = vi.fn();
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        num={3}
        characters={{ c1: "DORANTE" }}
        annotations={[{ ...rangedAnnotation, startChar: null, endChar: null }, rangedAnnotation]}
        onToggleAnnotations={onToggle}
      />,
    );
    // whole-line annotation present -> blue number, no far-right icon
    expect(container.querySelector('[class*="annotationsIndicator"]')).toBeNull();
    const num = container.querySelector('[class*="repliqueNum"]') as HTMLElement;
    expect(num.className).toContain("repliqueNumAnnotated");
    fireEvent.click(num);
    expect(onToggle).toHaveBeenCalledWith("l1");
    // ranged annotation still colors its words
    const span = container.querySelector('[class*="annotatedText"]');
    expect(span?.textContent).toBe("Bonjour");
  });

  it("whole-line annotations color the line number blue instead of showing the icon", () => {
    const onToggle = vi.fn();
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        num={3}
        characters={{ c1: "DORANTE" }}
        annotations={[{ ...rangedAnnotation, startChar: null, endChar: null }]}
        onToggleAnnotations={onToggle}
      />,
    );
    expect(container.querySelector('[class*="annotationsIndicator"]')).toBeNull();
    const num = container.querySelector('[class*="repliqueNum"]') as HTMLElement;
    expect(num.className).toContain("repliqueNumAnnotated");
    fireEvent.click(num);
    expect(onToggle).toHaveBeenCalledWith("l1");
  });

  it("shows no indicator when the line has no annotations", () => {
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={false}
        characters={{ c1: "DORANTE" }}
      />,
    );
    expect(container.querySelector('[class*="annotationsIndicator"]')).toBeNull();
  });
});

describe("ScriptLine caret on edit start (#314)", () => {
  afterEach(() => cleanup());

  it("restores the caret where the user clicked when entering edit mode, not at the start", () => {
    const { container } = render(
      <ScriptLine
        line={line}
        lineInfo={lineInfo}
        content={content}
        isEditable={true}
        characters={{ c1: "DORANTE" }}
      />,
    );
    const text = container.querySelector('[class*="repliqueText"]') as HTMLElement;
    const textNode = text.childNodes[0] as Node;
    // pretend the user clicked at offset 5 ("Bonjour| monsieur."); the mock
    // delegates everything else to the real selection (the layout effect
    // calls removeAllRanges/addRange on it)
    const fakeRange = { startContainer: textNode, startOffset: 5 } as Range;
    const real = document.getSelection()!;
    const fake = new Proxy(real, {
      get(target, prop) {
        if (prop === "rangeCount") return 1;
        if (prop === "getRangeAt") return () => fakeRange;
        const v = Reflect.get(target, prop);
        // jsdom validates `this` on Selection methods: bind to the real target
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    const spy = vi.spyOn(document, "getSelection").mockImplementation(() => fake);
    fireEvent.focus(text);
    spy.mockRestore();
    // the layout effect re-applied the caret at the click offset after the
    // edit-mode innerHTML swap
    const sel = document.getSelection();
    expect(sel && sel.rangeCount > 0).toBe(true);
    expect(sel?.getRangeAt(0).startOffset).toBe(5);
  });
});

describe("ScriptLineToBe placeholder states (#314)", () => {
  afterEach(() => cleanup());

  function renderToBe(overrides: Record<string, unknown> = {}) {
    const props = {
      characters: { c1: "DORANTE" },
      pos: 2,
      insertHeading: vi.fn(),
      insertFreetextLine: vi.fn(),
      insertCueLine: vi.fn(),
      ...overrides,
    };
    const utils = render(<ScriptLineToBe {...props} />);
    return { ...utils, props };
  }

  it("instructions start with 'Type to insert' and offer clickable heading / cue line / free text", () => {
    renderToBe();
    expect(screen.getByText(/Type to insert a new/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "heading" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "cue line" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "free text" })).toBeTruthy();
  });

  it("clicking 'free text' inserts an empty freetext line at pos; 'heading'/'cue line' open their menus", () => {
    const { container, props } = renderToBe();
    fireEvent.click(screen.getByRole("button", { name: "free text" }));
    expect(props.insertFreetextLine).toHaveBeenCalledWith(2, "");
    // both menus hidden initially
    expect(container.querySelectorAll('[class*="hidden"]').length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "heading" }));
    expect(container.querySelectorAll('[class*="hidden"]').length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "cue line" }));
    expect(container.querySelectorAll('[class*="hidden"]').length).toBe(1); // one open, one closed
  });

  it("shows the hover state (adjacentEditing class) only when a neighbour line is edited", () => {
    const { container, rerender } = renderToBe();
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).not.toContain("adjacentEditing");
    rerender(<ScriptLineToBe characters={{ c1: "DORANTE" }} pos={2} adjacentEditing />);
    expect((container.firstElementChild as HTMLElement).className).toContain("adjacentEditing");
  });

  it("each heading level row is clickable and inserts a heading at pos with that level", () => {
    const { props } = renderToBe();
    fireEvent.click(screen.getByRole("button", { name: "heading" }));
    fireEvent.click(screen.getByRole("button", { name: /Heading level 2/ }));
    expect(props.insertHeading).toHaveBeenCalledWith(2, 2);
    fireEvent.click(screen.getByRole("button", { name: /^0Title/ }));
    expect(props.insertHeading).toHaveBeenCalledWith(2, 0);
  });

  it("each character row is clickable and inserts a cue line for that character", () => {
    const { props } = renderToBe();
    fireEvent.click(screen.getByRole("button", { name: "cue line" }));
    fireEvent.click(screen.getByRole("button", { name: /DORANTE/ }));
    expect(props.insertCueLine).toHaveBeenCalledWith(2, "c1");
  });

  it("the 'New character' row inserts a cue line with a fresh id and a generated name", () => {
    const { props } = renderToBe();
    fireEvent.click(screen.getByRole("button", { name: "cue line" }));
    fireEvent.click(screen.getByRole("button", { name: /New character 2/ }));
    expect(props.insertCueLine).toHaveBeenCalledTimes(1);
    const [pos, charId, name] = props.insertCueLine.mock.calls[0];
    expect(pos).toBe(2);
    expect(charId).toMatch(/^[0-9a-f-]{36}$/);
    expect(name).toBe("New character 2");
  });

  it("keyboard digits pick menu rows too: 0 creates a new character, 1 picks the first character", () => {
    const { container, props } = renderToBe();
    const el = container.firstElementChild as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "cue line" }));
    fireEvent.keyUp(el, { key: "1" });
    expect(props.insertCueLine).toHaveBeenCalledWith(2, "c1");
    fireEvent.keyUp(el, { key: "0" });
    expect(props.insertCueLine).toHaveBeenCalledTimes(2);
    expect(props.insertCueLine.mock.calls[1][2]).toBe("New character 2");
    fireEvent.click(screen.getByRole("button", { name: "heading" }));
    fireEvent.keyUp(el, { key: "3" });
    expect(props.insertHeading).toHaveBeenCalledWith(2, 3);
  });
});
