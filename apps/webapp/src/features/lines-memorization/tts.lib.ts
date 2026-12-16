/**
 * TTS playback engine for the Memorization tab (#326).
 *
 * Cloud-first: each line's audio is a cached mp3 (tts_audio_clips, rendered by
 * the worker) fetched via a presigned url. When the engine is "device" or
 * the clip is not ready (null url / audio error), we fall back to the on-device
 * Web Speech API so playback never dead-ends.
 */

export interface TtsPlayableLine {
  id: string;
  text: string;
}

export type TtsEngine = "cloud" | "device";

/** minimal Audio element surface (injectable for tests) */
export interface TtsAudioLike {
  playbackRate: number;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play(): Promise<void>;
  pause(): void;
}

/** minimal SpeechSynthesis surface (injectable for tests) */
export interface TtsSynthLike {
  speak(utterance: TtsUtteranceLike): void;
  cancel(): void;
  pause(): void;
  resume(): void;
}

export interface TtsUtteranceLike {
  text: string;
  rate: number;
  voice: unknown;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface TtsPlayerDeps {
  engine: TtsEngine;
  rate: number;
  /** playable url for the line's cached clip, or null to use device speech */
  getCloudUrl: (lineId: string) => Promise<string | null>;
  createAudio: (url: string) => TtsAudioLike;
  synth: TtsSynthLike;
  createUtterance: (text: string) => TtsUtteranceLike;
  /** resolve a stored voice name to a SpeechSynthesisVoice (device engine) */
  resolveVoice?: (name: string | undefined) => unknown;
  voiceName?: string;
}

export interface TtsPlayerCallbacks {
  onLineStart?: (index: number, line: TtsPlayableLine) => void;
  onFinished?: () => void;
  onStateChange?: (state: { playing: boolean; index: number }) => void;
  /**
   * the cloud <audio> element that just started playing, or null when the
   * line falls back to device speech / playback stops — feeds the real-time
   * waveform analyser (#326)
   */
  onAudioElement?: (audio: TtsAudioLike | null) => void;
}

export interface TtsPlayer {
  play(): void;
  pause(): void;
  stop(): void;
  next(): void;
  prev(): void;
  readonly playing: boolean;
  readonly currentIndex: number;
}

export function createTtsPlayer(
  lines: TtsPlayableLine[],
  deps: TtsPlayerDeps,
  callbacks: TtsPlayerCallbacks = {},
): TtsPlayer {
  let index = 0;
  let playing = false;
  let stopped = true;
  let currentAudio: TtsAudioLike | null = null;

  const emit = () =>
    callbacks.onStateChange?.({ playing, index: Math.min(index, lines.length - 1) });

  function stopCurrent() {
    if (currentAudio) {
      currentAudio.onended = null;
      currentAudio.onerror = null;
      currentAudio.pause();
      currentAudio = null;
      callbacks.onAudioElement?.(null);
    }
    deps.synth.cancel();
  }

  function advance() {
    if (stopped) return;
    index++;
    if (index >= lines.length) {
      playing = false;
      stopped = true;
      emit();
      callbacks.onFinished?.();
      return;
    }
    void playLine(index);
  }

  function fallbackToDevice(i: number) {
    callbacks.onAudioElement?.(null); // device speech has no analysable audio node
    const utterance = deps.createUtterance(lines[i].text);
    utterance.rate = deps.rate;
    utterance.voice = deps.resolveVoice?.(deps.voiceName);
    utterance.onend = () => advance();
    utterance.onerror = () => advance();
    deps.synth.speak(utterance);
  }

  async function playLine(i: number) {
    const line = lines[i];
    if (!line) {
      advance(); // out of bounds (e.g. empty selection): skip, don't crash
      return;
    }
    callbacks.onLineStart?.(i, line);
    emit();
    let url: string | null = null;
    if (deps.engine === "cloud") {
      try {
        url = await deps.getCloudUrl(line.id);
      } catch {
        url = null;
      }
    }
    if (stopped) return; // stopped while resolving the url
    if (url) {
      const audio = deps.createAudio(url);
      audio.playbackRate = deps.rate;
      audio.onended = () => advance();
      audio.onerror = () => fallbackToDevice(i);
      currentAudio = audio;
      callbacks.onAudioElement?.(audio);
      try {
        await audio.play();
      } catch {
        if (!stopped) fallbackToDevice(i);
      }
    } else {
      fallbackToDevice(i);
    }
  }

  return {
    play() {
      if (playing) return;
      if (stopped) {
        stopped = false;
        if (index >= lines.length) index = 0;
      }
      if (lines.length === 0) {
        // empty selection (e.g. character with no lines): nothing to read
        playing = false;
        stopped = true;
        emit();
        callbacks.onFinished?.();
        return;
      }
      playing = true;
      emit();
      void playLine(index);
    },
    pause() {
      if (!playing) return;
      playing = false;
      if (currentAudio) currentAudio.pause();
      else deps.synth.pause();
      emit();
    },
    stop() {
      stopped = true;
      playing = false;
      index = 0;
      stopCurrent();
      emit();
    },
    next() {
      stopCurrent();
      index = Math.min(index + 1, lines.length - 1);
      if (playing && !stopped) void playLine(index);
      else emit();
    },
    prev() {
      stopCurrent();
      index = Math.max(index - 1, 0);
      if (playing && !stopped) void playLine(index);
      else emit();
    },
    get playing() {
      return playing;
    },
    get currentIndex() {
      return index;
    },
  };
}

/** pick the best available on-device voice for a language (phase-1 fallback) */
export function pickDeviceVoice(
  synth: { getVoices(): { name: string; lang: string; localService: boolean }[] },
  lang: string,
  preferredName?: string,
): unknown {
  const voices = synth.getVoices();
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase()));
  const scored = (v: { name: string; localService: boolean }) => {
    const n = v.name.toLowerCase();
    let score = 0;
    if (n.includes("neural") || n.includes("premium") || n.includes("enhanced")) score += 4;
    if (n.includes("siri")) score += 3;
    if (n.includes("google")) score += 2;
    if (v.localService) score += 1;
    return score;
  };
  return [...langVoices].sort((a, b) => scored(b) - scored(a))[0] ?? voices[0] ?? null;
}
