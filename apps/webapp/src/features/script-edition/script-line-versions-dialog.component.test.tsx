import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ScriptLineVersionsDialog } from "./script-line-versions-dialog.component";
import type { CueLineContent, Line, LineInfo } from "../script/script.models";

// ScriptLine is a heavy editor component; these tests target the dialog itself
vi.mock("../script/script-line.component", () => ({
  default: () => <div data-testid="script-line" />,
}));

vi.mock("../play-admin/play.context", () => ({
  usePlayContext: () => ({
    dataOrThrow: () => ({ participants: { john: { fullName: "John Doe" } } }),
  }),
}));

const line: Line = {
  id: "line-1",
  type: "chartext",
  lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
};

const lineInfo: LineInfo = {
  hasDraft: false,
  hasSharedDraft: false,
  hasPreviousVersions: true,
  isNewUnsaved: false,
};

function makeContent(overrides: Partial<CueLineContent> = {}): CueLineContent {
  return {
    id: "content-1",
    lineId: "line-1",
    type: "saved_version",
    version: 1,
    lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
    authorUsername: "john",
    lineType: "chartext",
    characters: ["hamlet"],
    text: "To be, or not to be",
    ...overrides,
  };
}

function renderDialog(overrides: Partial<Parameters<typeof ScriptLineVersionsDialog>[0]> = {}) {
  const props = {
    onOK: vi.fn(),
    line,
    lineInfo,
    currentContent: makeContent({ version: 3 }),
    sharedDraftContents: [],
    previousVersionsContents: [],
    characters: { hamlet: "HAMLET" },
    ...overrides,
  };
  render(<ScriptLineVersionsDialog {...props} />);
  return props;
}

describe("ScriptLineVersionsDialog (issue 325)", () => {
  afterEach(() => cleanup());

  it("renders a version whose author is missing from the participants map", () => {
    renderDialog({
      previousVersionsContents: [makeContent({ id: "c2", authorUsername: "ghost", version: 2 })],
    });
    expect(screen.getByText(/\(@ghost\)/)).toBeTruthy();
  });

  it("renders the Someone fallback when the author username is empty", () => {
    renderDialog({
      previousVersionsContents: [makeContent({ id: "c2", authorUsername: "", version: 2 })],
    });
    expect(screen.getByText("Someone")).toBeTruthy();
  });

  it("closes when the backdrop is clicked", () => {
    const props = renderDialog();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.parentElement as HTMLElement);
    expect(props.onOK).toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    const props = renderDialog();
    fireEvent.keyUp(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onOK).toHaveBeenCalled();
  });
});
