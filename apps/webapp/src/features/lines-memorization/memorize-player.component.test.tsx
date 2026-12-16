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
let lineAudioUrl: string | null = null;
vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    tts: {
      getPreferences: {
        queryOptions: () => ({
          queryKey: ["tts.getPreferences"],
          queryFn: async () => ({ preferences: { engine: "cloud", rate: 1 } }),
        }),
      },
      lineAudio: {
        queryOptions: () => ({
          queryKey: ["tts.lineAudio"],
          queryFn: async () => ({ clip: lineAudioUrl ? { id: "c" } : null, url: lineAudioUrl }),
        }),
      },
    },
  }),
}));

const audioInstances: {
  playbackRate: number;
  src: string;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
}[] = [];

const fetchMock = vi.fn().mockResolvedValue({
  ok: true,
  blob: async () => new Blob(["mp3"]),
});

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ getToken: async () => "clerk-token-123" }),
}));

beforeAllSetup();
function beforeAllSetup() {
  vi.stubGlobal(
    "Audio",
    class {
      playbackRate = 1;
      src = "";
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      constructor(src?: string) {
        if (src) this.src = src;
        audioInstances.push(this);
      }
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  // jsdom has no URL.createObjectURL
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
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

function renderBar(onClose = vi.fn(), onCurrentLine?: (id: string | null) => void) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemorizePlayerBar
        uri="play-uri-1"
        lines={LINES}
        onClose={onClose}
        onCurrentLine={onCurrentLine}
      />
    </QueryClientProvider>,
  );
  return onClose;
}

describe("MemorizePlayerBar (#326)", () => {
  afterEach(() => {
    cleanup();
    speakMock.mockClear();
    fetchMock.mockClear();
    lineAudioUrl = null;
    audioInstances.length = 0;
  });

  it("auto-starts and speaks the first line via device fallback", async () => {
    renderBar();
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    expect(speakMock.mock.calls[0][0].text).toBe("First line");
    // the bar no longer repeats the line text (the script highlights it),
    // only the progress counter remains
    expect(screen.queryByTestId("memorize-current-line")).toBeNull();
    expect(screen.getByTestId("memorize-player").textContent).toContain("1/2");
  });

  it("all bar buttons are visible (not discrete)", async () => {
    renderBar();
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    const bar = screen.getByTestId("memorize-player");
    // auto-started, so the middle button shows "Pause" while playing
    for (const label of ["Previous line", "Pause", "Next line", "Close player"]) {
      const btn = screen.getByRole("button", { name: label });
      expect(btn.className).not.toContain("discrete");
    }
    expect(bar.querySelectorAll("button").length).toBe(4);
  });

  it("close button stops playback and calls onClose", async () => {
    const onClose = renderBar();
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByLabelText("Close player"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("reports the current line id for scroll-follow and shows the waveform (#326)", async () => {
    const onCurrentLine = vi.fn();
    renderBar(vi.fn(), onCurrentLine);
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    await waitFor(() => expect(onCurrentLine).toHaveBeenCalledWith("l1"));
    // device fallback while playing: pulsing bars are shown next to the line
    expect(screen.getByTestId("waveform-analyser")).toBeTruthy();
    expect(document.querySelectorAll('[class*="deviceBars"] > span').length).toBe(5);
  });

  it("play/pause button toggles playback state", async () => {
    renderBar();
    // auto-start: the button shows "Pause" while playing
    const pauseBtn = await screen.findByRole("button", { name: "Pause" });
    fireEvent.click(pauseBtn);
    await waitFor(() => expect(screen.getByRole("button", { name: "Play" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy());
  });

  it("fetches the cloud clip with the Clerk token and plays the blob URL (#326)", async () => {
    lineAudioUrl = "/tts-audio?uri=play-uri-1&lineId=l1";
    renderBar();
    await waitFor(() => expect(audioInstances.length).toBe(1));
    const audio = audioInstances[0];
    // <audio src> cannot send the Authorization header: the mp3 is fetched
    // with the Bearer token and played via a (same-origin) blob URL
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/tts-audio?uri=play-uri-1&lineId=l1"),
      expect.objectContaining({
        headers: { Authorization: "Bearer clerk-token-123" },
      }),
    );
    expect(audio.src).toBe("blob:mock-url");
    expect(audio.play).toHaveBeenCalledOnce();
    expect(speakMock).not.toHaveBeenCalled();
  });
});
