import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import ScriptLine from "./script-line.component";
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
