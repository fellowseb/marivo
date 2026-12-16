import { describe, it, expect, vi } from "vitest";
import {
  createTtsPlayer,
  pauseDurationMs,
  pickDeviceVoice,
  type TtsAudioLike,
  type TtsUtteranceLike,
} from "./tts.lib";

const LINES = [
  { id: "l1", text: "First line" },
  { id: "l2", text: "Second line" },
  { id: "l3", text: "Third line" },
];

function fakeAudio(): TtsAudioLike & { triggerEnded(): void; triggerError(): void } {
  return {
    playbackRate: 1,
    onended: null,
    onerror: null,
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(),
    triggerEnded() {
      this.onended?.();
    },
    triggerError() {
      this.onerror?.();
    },
  };
}

function fakeSynth() {
  const spoken: TtsUtteranceLike[] = [];
  return {
    spoken,
    speak: vi.fn((u: TtsUtteranceLike) => {
      spoken.push(u);
    }),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
}

function makeDeps(overrides: Partial<Parameters<typeof createTtsPlayer>[1]> = {}) {
  const audios: ReturnType<typeof fakeAudio>[] = [];
  return {
    audios,
    deps: {
      engine: "cloud" as const,
      rate: 1,
      getCloudUrl: vi.fn().mockResolvedValue("http://clip/l1.mp3"),
      createAudio: vi.fn((url: string) => {
        const a = fakeAudio();
        void url;
        audios.push(a);
        return a;
      }),
      synth: fakeSynth(),
      createUtterance: (text: string) => ({
        text,
        rate: 1,
        voice: null,
        onend: null,
        onerror: null,
      }),
      ...overrides,
    },
  };
}

describe("createTtsPlayer", () => {
  it("plays cloud audio for each line and advances on ended", async () => {
    const { deps, audios } = makeDeps();
    const started: number[] = [];
    const player = createTtsPlayer(LINES, deps, { onLineStart: (i) => started.push(i) });
    player.play();
    await vi.waitFor(() => expect(audios.length).toBe(1));
    expect(started).toEqual([0]);
    expect(deps.createAudio).toHaveBeenCalledWith("http://clip/l1.mp3");
    expect(audios[0].playbackRate).toBe(1);

    audios[0].triggerEnded();
    await vi.waitFor(() => expect(audios.length).toBe(2));
    expect(started).toEqual([0, 1]);

    audios[1].triggerEnded();
    await vi.waitFor(() => expect(audios.length).toBe(3));
    audios[2].triggerEnded();
    await vi.waitFor(() => expect(player.playing).toBe(false));
  });

  it("falls back to device speech when the cloud url is null", async () => {
    const { deps } = makeDeps({ getCloudUrl: vi.fn().mockResolvedValue(null) });
    const player = createTtsPlayer(LINES, deps);
    player.play();
    await vi.waitFor(() => expect(deps.synth.speak).toHaveBeenCalledOnce());
    expect((deps.synth.speak as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe("First line");
    expect(deps.createAudio).not.toHaveBeenCalled();
  });

  it("falls back to device speech when the audio element errors", async () => {
    const { deps, audios } = makeDeps();
    const player = createTtsPlayer(LINES, deps);
    player.play();
    await vi.waitFor(() => expect(audios.length).toBe(1));
    audios[0].triggerError();
    await vi.waitFor(() => expect(deps.synth.speak).toHaveBeenCalledOnce());
  });

  it("reports the playing audio element via onAudioElement (waveform analyser, #326)", async () => {
    const { deps } = makeDeps({ getCloudUrl: vi.fn().mockResolvedValue(null) });
    const events: (object | null)[] = [];
    const player = createTtsPlayer(LINES, deps, {
      onAudioElement: (a) => events.push(a),
    });
    player.play();
    // device fallback (url null): no audio element
    await vi.waitFor(() => expect(deps.synth.speak).toHaveBeenCalledOnce());
    expect(events).toEqual([null]);
    player.stop();
    // stopCurrent only emits when an audio was active; here device speech, so no extra event
    expect(events.filter((e) => e !== null)).toEqual([]);

    // cloud line: the created audio element is reported
    const cloud = makeDeps();
    const events2: (object | null)[] = [];
    const player2 = createTtsPlayer(LINES, cloud.deps, {
      onAudioElement: (a) => events2.push(a),
    });
    player2.play();
    await vi.waitFor(() => expect(cloud.audios.length).toBe(1));
    expect(events2).toEqual([cloud.audios[0]]);
    player2.stop();
    expect(events2.at(-1)).toBeNull();
  });

  it("pauses on non-spoken (own) lines instead of reading them, then advances (#326)", async () => {
    vi.useFakeTimers();
    try {
      const { deps, audios } = makeDeps();
      const started: number[] = [];
      const audioEvents: unknown[] = [];
      const lines = [
        { id: "mine", text: "My own line to say myself", spoken: false },
        { id: "l1", text: "First line" },
      ];
      const player = createTtsPlayer(lines, deps, {
        onLineStart: (i) => started.push(i),
        onAudioElement: (a) => audioEvents.push(a),
      });
      player.play();
      await vi.advanceTimersByTimeAsync(0);
      expect(started).toEqual([0]);
      // no audio, no speech for an own line; analyser told there is no element
      expect(deps.createAudio).not.toHaveBeenCalled();
      expect(deps.synth.speak).not.toHaveBeenCalled();
      expect(audioEvents).toEqual([null]);
      // after the estimated pause duration, it advances to the next line
      await vi.advanceTimersByTimeAsync(pauseDurationMs("My own line to say myself", 1));
      expect(started).toEqual([0, 1]);
      await vi.waitFor(() => expect(audios.length).toBe(1));
    } finally {
      vi.useRealTimers();
    }
  });

  it("pause() during a pause-line freezes the remaining time; play() resumes it", async () => {
    vi.useFakeTimers();
    try {
      const { deps } = makeDeps();
      const started: number[] = [];
      const lines = [
        { id: "mine", text: "My own line to say myself", spoken: false },
        { id: "l1", text: "First line" },
      ];
      const player = createTtsPlayer(lines, deps, { onLineStart: (i) => started.push(i) });
      const total = pauseDurationMs("My own line to say myself", 1);
      player.play();
      await vi.advanceTimersByTimeAsync(500);
      player.pause();
      // time passes while paused: must NOT advance
      await vi.advanceTimersByTimeAsync(10000);
      expect(started).toEqual([0]);
      player.play();
      // only the remaining ~total-500 ms should be needed
      await vi.advanceTimersByTimeAsync(total - 500 + 50);
      expect(started).toEqual([0, 1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauseDurationMs scales with word count and rate, clamped", () => {
    const ten = "one two three four five six seven eight nine ten";
    expect(pauseDurationMs(ten, 1)).toBe(10 * 430);
    expect(pauseDurationMs(ten, 2)).toBe(Math.round((10 * 430) / 2));
    expect(pauseDurationMs("one two three", 1)).toBe(1500); // min clamp
    expect(pauseDurationMs("word ".repeat(200), 1)).toBe(15000); // max clamp
  });

  it("next/prev while paused still report the new line so the UI follows the seek (#326)", async () => {
    const { deps, audios } = makeDeps();
    const started: number[] = [];
    const player = createTtsPlayer(LINES, deps, { onLineStart: (i) => started.push(i) });
    player.play();
    await vi.waitFor(() => expect(audios.length).toBe(1));
    player.pause();
    player.next();
    expect(started.at(-1)).toBe(1);
    expect(audios.length).toBe(1); // no new audio started while paused
    player.prev();
    expect(started.at(-1)).toBe(0);
    expect(audios.length).toBe(1);
  });

  it("announce lines fetch their cloud clip with the announce flag (#326)", async () => {
    const { deps, audios } = makeDeps(); // engine "cloud", url always resolves
    const player = createTtsPlayer(
      [{ id: "h1", text: "Act I Scene 2", spoken: true, announce: true }],
      deps,
    );
    player.play();
    await vi.waitFor(() => expect(deps.getCloudUrl).toHaveBeenCalledWith("h1", true));
    await vi.waitFor(() => expect(audios.length).toBe(1)); // cloud clip, not device
    expect(deps.synth.speak).not.toHaveBeenCalled();
  });

  it("announce lines fall back to device speech when no clip is ready", async () => {
    const { deps } = makeDeps({ getCloudUrl: vi.fn().mockResolvedValue(null) });
    const player = createTtsPlayer(
      [{ id: "h1", text: "Act I Scene 2", spoken: true, announce: true }],
      deps,
    );
    player.play();
    await vi.waitFor(() => expect(deps.synth.speak).toHaveBeenCalledOnce());
    expect((deps.synth.speak as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe(
      "Act I Scene 2",
    );
  });

  it("play() with an empty line selection finishes immediately instead of crashing", async () => {
    const { deps } = makeDeps();
    const finished: string[] = [];
    const player = createTtsPlayer([], deps, { onFinished: () => finished.push("done") });
    expect(() => player.play()).not.toThrow();
    expect(player.playing).toBe(false);
    expect(finished).toEqual(["done"]);
    expect(deps.synth.speak).not.toHaveBeenCalled();
    expect(deps.createAudio).not.toHaveBeenCalled();
  });

  it("device engine never queries the cloud", async () => {
    const getCloudUrl = vi.fn();
    const { deps } = makeDeps({ engine: "device", getCloudUrl });
    const player = createTtsPlayer(LINES, deps);
    player.play();
    await vi.waitFor(() => expect(deps.synth.speak).toHaveBeenCalledOnce());
    expect(getCloudUrl).not.toHaveBeenCalled();
  });

  it("next/prev jump lines and stop resets to the first line", async () => {
    const { deps, audios } = makeDeps();
    const states: { playing: boolean; index: number }[] = [];
    const player = createTtsPlayer(LINES, deps, {
      onStateChange: (s) => states.push(s),
    });
    player.play();
    await vi.waitFor(() => expect(audios.length).toBe(1));
    player.next();
    await vi.waitFor(() => expect(audios.length).toBe(2));
    expect(player.currentIndex).toBe(1);
    player.prev();
    await vi.waitFor(() => expect(audios.length).toBe(3));
    expect(player.currentIndex).toBe(0);
    player.stop();
    expect(player.playing).toBe(false);
    expect(player.currentIndex).toBe(0);
    expect(states.at(-1)).toEqual({ playing: false, index: 0 });
  });
});

describe("pickDeviceVoice", () => {
  it("prefers neural/premium voices of the requested language", () => {
    const synth = {
      getVoices: () => [
        { name: "Google US English", lang: "en-US", localService: false },
        { name: "Siri Female Premium", lang: "en-US", localService: true },
        { name: "Agnes", lang: "fr-FR", localService: true },
      ],
    };
    const picked = pickDeviceVoice(synth, "en-US") as { name: string };
    expect(picked.name).toBe("Siri Female Premium");
  });

  it("honours an exact preferred voice name", () => {
    const synth = {
      getVoices: () => [
        { name: "Google US English", lang: "en-US", localService: false },
        { name: "Samantha", lang: "en-US", localService: true },
      ],
    };
    const picked = pickDeviceVoice(synth, "en-US", "Samantha") as { name: string };
    expect(picked.name).toBe("Samantha");
  });
});
