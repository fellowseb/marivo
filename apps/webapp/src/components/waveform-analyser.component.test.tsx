import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import WaveformAnalyser from "./waveform-analyser.component";

// i18n is not initialized in unit tests: return the key
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function fakeAudioContext() {
  const analyser = {
    fftSize: 0,
    smoothingTimeConstant: 0,
    frequencyBinCount: 64,
    getByteFrequencyData: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  const instances: {
    createMediaElementSource: ReturnType<typeof vi.fn>;
    createAnalyser: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  }[] = [];
  class Ctx {
    destination = {};
    createMediaElementSource = vi.fn(() => source);
    createAnalyser = vi.fn(() => analyser);
    resume = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);
    constructor() {
      instances.push(this);
    }
  }
  return { Ctx, analyser, source, instances };
}

describe("WaveformAnalyser (#326)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders the canvas and, while the device voice speaks (no audio element), pulsing bars", () => {
    const { container } = render(<WaveformAnalyser audioElement={null} active={true} />);
    expect(screen.getByTestId("waveform-analyser")).toBeTruthy();
    expect(container.querySelector("canvas")).toBeTruthy();
    expect(container.querySelectorAll('[class*="deviceBars"] > span').length).toBe(5);
  });

  it("hides the device bars when paused or when a cloud audio element plays", () => {
    const el = {} as HTMLAudioElement;
    const { container, rerender } = render(<WaveformAnalyser audioElement={el} active={true} />);
    expect(container.querySelectorAll('[class*="deviceBars"] > span').length).toBe(0);
    rerender(<WaveformAnalyser audioElement={null} active={false} />);
    expect(container.querySelectorAll('[class*="deviceBars"] > span').length).toBe(0);
  });

  it("attaches an AnalyserNode to the audio element via AudioContext", async () => {
    const fake = fakeAudioContext();
    vi.stubGlobal("AudioContext", fake.Ctx);
    const el = {} as HTMLAudioElement;
    const { unmount } = render(<WaveformAnalyser audioElement={el} active={true} />);
    await vi.waitFor(() => expect(fake.instances.length).toBe(1));
    expect(fake.instances[0].createMediaElementSource).toHaveBeenCalledWith(el);
    expect(fake.instances[0].createAnalyser).toHaveBeenCalledOnce();
    expect(fake.source.connect).toHaveBeenCalledWith(fake.analyser);
    unmount();
    // the per-element source is disconnected; the shared context closes on unmount
    expect(fake.source.disconnect).toHaveBeenCalled();
    expect(fake.instances[0].close).toHaveBeenCalled();
  });

  it("reuses ONE AudioContext across lines (a new one per line would stay suspended => silence)", async () => {
    const fake = fakeAudioContext();
    vi.stubGlobal("AudioContext", fake.Ctx);
    const el1 = {} as HTMLAudioElement;
    const el2 = {} as HTMLAudioElement;
    const { rerender, unmount } = render(<WaveformAnalyser audioElement={el1} active={true} />);
    await vi.waitFor(() => expect(fake.instances.length).toBe(1));
    rerender(<WaveformAnalyser audioElement={el2} active={true} />);
    await vi.waitFor(() =>
      expect(fake.instances[0].createMediaElementSource).toHaveBeenCalledTimes(2),
    );
    expect(fake.instances.length).toBe(1); // still the same context
    unmount();
  });

  it("does not crash without AudioContext (idle canvas)", () => {
    vi.stubGlobal("AudioContext", undefined);
    const { container } = render(
      <WaveformAnalyser audioElement={{} as HTMLAudioElement} active={true} />,
    );
    expect(container.querySelector("canvas")).toBeTruthy();
  });
});
