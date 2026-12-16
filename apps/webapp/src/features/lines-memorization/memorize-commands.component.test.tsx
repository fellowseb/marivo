import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MemorizeCommands from "./memorize-commands.component";
import type { OutlineEntry } from "./memorize-options.lib";

const OUTLINE: OutlineEntry[] = [
  { lineId: "h1", heading: "Act I", headingLevel: 0 },
  { lineId: "h2", heading: "Act II", headingLevel: 0 },
];
const CHARACTERS = { c1: "HAMLET", c2: "OPHELIA" };

let progress = { totalLines: 10, readyLines: 4, failedLines: 0 };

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
        onStart={onStart}
      />
    </QueryClientProvider>,
  );
  return onStart;
}

describe("MemorizeCommands (#326)", () => {
  afterEach(() => {
    cleanup();
    progress = { totalLines: 10, readyLines: 4, failedLines: 0 };
  });

  it("lists all play characters and all outline parts, all selected by default", async () => {
    renderDialog();
    const charSelect = screen.getByLabelText("Character") as HTMLSelectElement;
    const options = Array.from(charSelect.options).map((o) => o.textContent);
    expect(options).toEqual(["All characters", "HAMLET", "OPHELIA"]);
    const parts = screen.getByTestId("memorize-parts");
    const checkboxes = Array.from(parts.querySelectorAll("input[type=checkbox]"));
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes.every((c) => (c as HTMLInputElement).checked)).toBe(true);
  });

  it("Start is disabled with a loader until TTS progress is complete, then fires options", async () => {
    const onStart = renderDialog();
    const start = (await screen.findByRole("button")) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    // not just a loader: a progress percentage is shown (4/10 = 40%)
    await waitFor(() => expect(start.textContent).toContain("40%"));
    progress = { totalLines: 10, readyLines: 10, failedLines: 0 };
    await waitFor(
      () => expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(false),
      {
        timeout: 5000,
      },
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onStart).toHaveBeenCalledOnce();
    expect(onStart.mock.calls[0][0]).toMatchObject({
      characterId: null,
      selectedPartIds: ["h1", "h2"],
      onlyCueLines: false,
    });
  });

  it("randomize is only enabled when only-cue-lines is checked", async () => {
    renderDialog();
    const randomize = screen.getByLabelText("Randomize lines") as HTMLInputElement;
    const onlyCue = screen.getByLabelText(/Only my lines/);
    expect(randomize.disabled).toBe(true);
    fireEvent.click(onlyCue);
    expect(randomize.disabled).toBe(false);
    // hide-my-lines needs a character
    const hideMy = screen.getByLabelText("Hide my lines") as HTMLInputElement;
    expect(hideMy.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Character"), { target: { value: "c1" } });
    expect(hideMy.disabled).toBe(false);
  });
});
