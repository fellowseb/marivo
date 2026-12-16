import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MemorizePlayerBar from "./memorize-player.component";

const LINES = [
  { id: "l1", text: "First line" },
  { id: "l2", text: "Second line" },
];

// no cloud clip ready -> device fallback must speak
const speakMock = vi.fn();
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    tts: {
      getPreferences: {
        queryOptions: () => ({
          queryKey: ["tts.getPreferences"],
          queryFn: async () => ({ preferences: { engine: "device", rate: 1 } }),
        }),
      },
      lineAudio: {
        queryOptions: () => ({
          queryKey: ["tts.lineAudio"],
          queryFn: async () => ({ clip: null, url: null }),
        }),
      },
    },
  }),
}));

beforeAllSetup();
function beforeAllSetup() {
  vi.stubGlobal(
    "Audio",
    class {
      playbackRate = 1;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
    },
  );
  vi.stubGlobal("speechSynthesis", {
    speak: speakMock,
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: () => [],
  });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      text: string;
      rate = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
}

function renderBar(onClose = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemorizePlayerBar uri="play-uri-1" lines={LINES} onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

describe("MemorizePlayerBar (#326)", () => {
  afterEach(() => {
    cleanup();
    speakMock.mockClear();
  });

  it("auto-starts and speaks the first line via device fallback", async () => {
    renderBar();
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    expect(speakMock.mock.calls[0][0].text).toBe("First line");
    expect((await screen.findByTestId("memorize-current-line")).textContent).toBe("First line");
    expect(screen.getByTestId("memorize-player").textContent).toContain("1/2");
  });

  it("close button stops playback and calls onClose", async () => {
    const onClose = renderBar();
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByLabelText("Close player"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
