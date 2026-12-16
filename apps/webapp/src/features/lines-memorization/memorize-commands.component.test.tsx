import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MemorizeCommands from "./memorize-commands.component";
import type { OutlineEntry } from "./memorize-options.lib";

const OUTLINE: OutlineEntry[] = [
  { lineId: "h1", heading: "Act I", headingLevel: 0 },
  { lineId: "h2", heading: "Act II", headingLevel: 0 },
];
const CHARACTERS = { c1: "HAMLET", c2: "OPHELIA" };
const LINES_IN_ORDER = [
  { id: "h1", type: "heading" as const, text: "Act I", characters: [], headingLevel: 1 },
  {
    id: "l1",
    type: "chartext" as const,
    text: "To be",
    characters: ["c1"],
    headingLevel: undefined,
  },
  { id: "h2", type: "heading" as const, text: "Act II", characters: [], headingLevel: 1 },
  {
    id: "l2",
    type: "chartext" as const,
    text: "Or not",
    characters: ["c2"],
    headingLevel: undefined,
  },
];

let progress = { totalLines: 10, readyLines: 4, pendingLines: 0, failedLines: 0 };

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    tts: {
      progress: {
        queryOptions: (_input?: unknown, opts?: Record<string, unknown>) => ({
          queryKey: ["tts.progress"],
          queryFn: async () => ({ progress, voice: "default" }),
          ...opts,
        }),
      },
    },
  }),
}));

function renderDialog(onStart = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemorizeCommands
        uri="play-uri-1"
        characters={CHARACTERS}
        outline={OUTLINE}
        linesInOrder={LINES_IN_ORDER}
        onStart={onStart}
      />
    </QueryClientProvider>,
  );
  return onStart;
}

describe("MemorizeCommands (#326)", () => {
  afterEach(() => {
    cleanup();
    progress = { totalLines: 10, readyLines: 4, pendingLines: 0, failedLines: 0 };
  });

  it("lists all play characters in a single-select, first one selected by default", async () => {
    renderDialog();
    const listbox = await screen.findByRole("listbox", { name: "Character" });
    expect(listbox.getAttribute("aria-multiselectable")).toBeNull();
    const hamlet = within(listbox).getByRole("button", { name: "HAMLET" });
    const ophelia = within(listbox).getByRole("button", { name: "OPHELIA" });
    expect(hamlet.getAttribute("aria-pressed")).toBe("true");
    expect(ophelia.getAttribute("aria-pressed")).toBe("false");
    // switching character moves the selection
    fireEvent.click(ophelia);
    expect(ophelia.getAttribute("aria-pressed")).toBe("true");
    expect(hamlet.getAttribute("aria-pressed")).toBe("false");
  });

  it("parts is a multi-select of the outline, all selected by default, toggling works", async () => {
    renderDialog();
    const listbox = await screen.findByRole("listbox", { name: "Parts" });
    expect(listbox.getAttribute("aria-multiselectable")).toBe("true");
    const act1 = within(listbox).getByRole("button", { name: "Act I" });
    const act2 = within(listbox).getByRole("button", { name: "Act II" });
    expect(act1.getAttribute("aria-pressed")).toBe("true");
    expect(act2.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(act2);
    expect(act2.getAttribute("aria-pressed")).toBe("false");
    expect(act1.getAttribute("aria-pressed")).toBe("true");
  });

  it("Start is disabled with a loader + percentage until TTS progress is complete, then fires options", async () => {
    const onStart = renderDialog();
    const start = (await screen.findByRole("button", {
      name: /Preparing|Start/,
    })) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    // not just a loader: a progress percentage is shown (4/10 = 40%)
    await waitFor(() => expect(start.textContent).toContain("40%"));
    progress = { totalLines: 10, readyLines: 10, pendingLines: 0, failedLines: 0 };
    await waitFor(
      () =>
        expect(
          (screen.getByRole("button", { name: /Preparing|Start/ }) as HTMLButtonElement).disabled,
        ).toBe(false),
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalledOnce();
    expect(onStart.mock.calls[0][0]).toMatchObject({
      characterId: "c1", // first character by default
      selectedPartIds: ["h1", "h2"],
      onlyCueLines: false,
    });
  });

  it("counts failed clips as settled (device fallback) so Start enables even with a failed line", async () => {
    // 9 ready + 1 failed (e.g. moderated by the TTS provider) out of 10 lines:
    // nothing pending anymore, so the session can start (at 100%)
    progress = { totalLines: 10, readyLines: 9, pendingLines: 0, failedLines: 1 };
    renderDialog();
    const start = (await screen.findByRole("button", { name: "Start" })) as HTMLButtonElement;
    expect(start.disabled).toBe(false);
  });

  it("stays disabled while clips are still pending", async () => {
    progress = { totalLines: 10, readyLines: 9, pendingLines: 1, failedLines: 0 };
    renderDialog();
    const start = (await screen.findByRole("button", {
      name: /Preparing|Start/,
    })) as HTMLButtonElement;
    await waitFor(() => expect(start.textContent).toContain("90%"));
    expect(start.disabled).toBe(true);
  });

  it("Start is disabled with a hint when the selection has no line to read", async () => {
    renderDialog();
    // deselect all parts -> no line belongs to a selected part
    const listbox = await screen.findByRole("listbox", { name: "Parts" });
    for (const name of ["Act I", "Act II"]) {
      fireEvent.click(within(listbox).getByRole("button", { name }));
    }
    const start = (await screen.findByRole("button", {
      name: /Preparing|Start/,
    })) as HTMLButtonElement;
    await waitFor(() => expect(start.disabled).toBe(true));
    expect(screen.getByText(/No line to read/)).toBeTruthy();
  });

  it("randomize is only enabled when only-cue-lines is checked", async () => {
    renderDialog();
    const randomize = screen.getByLabelText("Randomize lines") as HTMLInputElement;
    const onlyCue = screen.getByLabelText(/Only my lines/);
    expect(randomize.disabled).toBe(true);
    fireEvent.click(onlyCue);
    expect(randomize.disabled).toBe(false);
  });
});
