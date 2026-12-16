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
  crossOrigin: string | null;
  src: string;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
}[] = [];

beforeAllSetup();
function beforeAllSetup() {
  vi.stubGlobal(
    "Audio",
    class {
      playbackRate = 1;
      crossOrigin: string | null = null;
      src = "";
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      constructor() {
        audioInstances.push(this);
      }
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
    lineAudioUrl = null;
    audioInstances.length = 0;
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

  it("reports the current line id for scroll-follow and shows the waveform (#326)", async () => {
    const onCurrentLine = vi.fn();
    renderBar(vi.fn(), onCurrentLine);
    await waitFor(() => expect(speakMock).toHaveBeenCalledOnce());
    await waitFor(() => expect(onCurrentLine).toHaveBeenCalledWith("l1"));
    // device fallback while playing: pulsing bars are shown next to the line
    expect(screen.getByTestId("waveform-analyser")).toBeTruthy();
    expect(document.querySelectorAll('[class*="deviceBars"] > span').length).toBe(5);
  });

  it("plays the cloud clip via the API proxy url with crossOrigin for the analyser (#326)", async () => {
    lineAudioUrl = "/tts-audio?uri=play-uri-1&lineId=l1";
    renderBar();
    await waitFor(() => expect(audioInstances.length).toBe(1));
    const audio = audioInstances[0];
    // API-relative url made absolute against the API base
    expect(audio.src).toContain("/tts-audio?uri=play-uri-1&lineId=l1");
    // crossOrigin=anonymous so the Web Audio analyser can read the stream
    expect(audio.crossOrigin).toBe("anonymous");
    expect(audio.play).toHaveBeenCalledOnce();
    expect(speakMock).not.toHaveBeenCalled();
  });
});
