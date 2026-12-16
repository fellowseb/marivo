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
  /**
   * false for the selected character's own lines: instead of being read
   * aloud, the player pauses on them long enough for the user to say them
   * (#326). Defaults to true.
   */
  spoken?: boolean;
  /**
   * true for synthetic "heading path" announcements (e.g. "Act I Scene 2")
   * inserted before the first line of a section: always spoken with the
   * device voice (no TTS clip exists for headings). The id is the section's
   * first line id so the highlight/scroll lands there.
   */
  announce?: boolean;
}

/**
 * How long the player pauses on a non-spoken (own) line: rough speech-rate
 * estimate (~140 wpm) scaled by the playback rate, clamped to a sane range.
 */
export function pauseDurationMs(text: string, rate: number): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  const ms = (words * 430) / Math.max(rate, 0.1);
  return Math.min(Math.max(Math.round(ms), 1500), 15000);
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
  /**
   * playable url for the line's cached clip, or null to use device speech.
   * `announce` marks section announcements (heading-path text keyed by the
   * heading's line id) (#326)
   */
  getCloudUrl: (lineId: string, announce?: boolean) => Promise<string | null>;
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
  // pause-line ("say it yourself") timer state, with pause/resume support
  let pauseTimer: ReturnType<typeof setTimeout> | null = null;
  let pauseStartedAt = 0;
  let pauseRemainingMs = 0;

  const emit = () =>
    callbacks.onStateChange?.({ playing, index: Math.min(index, lines.length - 1) });

  function clearPauseTimer() {
    if (pauseTimer) {
      clearTimeout(pauseTimer);
      pauseTimer = null;
    }
  }

  function startPauseTimer(ms: number) {
    pauseRemainingMs = ms;
    pauseStartedAt = Date.now();
    pauseTimer = setTimeout(() => {
      pauseTimer = null;
      pauseRemainingMs = 0;
      advance();
    }, ms);
  }

  function stopCurrent() {
    clearPauseTimer();
    pauseRemainingMs = 0;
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
    if (line.spoken === false) {
      // own line: no audio, just pause long enough to say it ourselves
      callbacks.onAudioElement?.(null);
      startPauseTimer(pauseDurationMs(line.text, deps.rate));
      return;
    }
    let url: string | null = null;
    if (deps.engine === "cloud") {
      try {
        url = await deps.getCloudUrl(line.id, line.announce === true);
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
      if (!stopped && pauseRemainingMs > 0 && !currentAudio) {
        // resume an interrupted pause-line ("say it yourself") timer
        startPauseTimer(pauseRemainingMs);
      } else if (!stopped && currentAudio) {
        // resume the paused audio element instead of restarting the line
        currentAudio.play().catch(() => {
          if (!stopped) fallbackToDevice(index);
        });
      } else {
        void playLine(index);
      }
      emit();
    },
    pause() {
      if (!playing) return;
      playing = false;
      if (pauseTimer) {
        // freeze the remaining pause-line time
        pauseRemainingMs = Math.max(pauseRemainingMs - (Date.now() - pauseStartedAt), 0);
        clearPauseTimer();
      } else if (currentAudio) currentAudio.pause();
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
      else {
        // paused: still report the new line so the UI (highlight, progress)
        // follows the seek
        callbacks.onLineStart?.(index, lines[index]);
        emit();
      }
    },
    prev() {
      stopCurrent();
      index = Math.max(index - 1, 0);
      if (playing && !stopped) void playLine(index);
      else {
        callbacks.onLineStart?.(index, lines[index]);
        emit();
      }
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
