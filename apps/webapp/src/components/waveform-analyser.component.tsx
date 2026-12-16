import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import styles from "./waveform-analyser.module.css";

interface WaveformAnalyserProps {
  /**
   * the cloud <audio> element currently playing (null when the line is read
   * by the on-device voice — speechSynthesis exposes no audio node to analyse)
   */
  audioElement: HTMLAudioElement | null;
  /** true while playback is running */
  active: boolean;
}

/**
 * Real-time "sound wave" visualization (issue 326): bars fed by a Web Audio
 * AnalyserNode attached to the playing <audio> element. When the device voice
 * speaks (no audio element) or playback is paused, animated/idle bars are
 * shown instead.
 */
function WaveformAnalyser(props: WaveformAnalyserProps) {
  const { t } = useTranslation("settings");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // one AudioContext for the whole session: a suspended context silences any
  // audio routed through MediaElementSource, so resume it on every play
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  // read via a ref so the rAF loop doesn't need the effect to re-run on pause
  const activeRef = useRef(props.active);
  useEffect(() => {
    activeRef.current = props.active;
    if (props.active) void ctxRef.current?.resume();
  }, [props.active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !props.audioElement) return;
    const Ctx = window.AudioContext;
    if (!Ctx) return; // very old browsers: canvas stays idle
    if (!ctxRef.current) {
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;
      analyser.connect(ctx.destination);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
    }
    const ctx = ctxRef.current;
    void ctx.resume();
    // NB: createMediaElementSource may only be called once per element — the
    // effect is keyed on audioElement and each line gets a fresh element
    const source = ctx.createMediaElementSource(props.audioElement);
    const analyser = analyserRef.current;
    if (analyser) source.connect(analyser);
    const data = new Uint8Array(analyser?.frequencyBinCount ?? 64);
    const g = canvas.getContext("2d");
    let raf = 0;
    const accent =
      getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() ||
      "#888888";
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!g || !analyser) return; // jsdom / no 2d context: nothing to paint
      analyser.getByteFrequencyData(data);
      const { width, height } = canvas;
      g.clearRect(0, 0, width, height);
      g.fillStyle = accent;
      const bars = 20;
      const bw = width / bars;
      for (let i = 0; i < bars; i++) {
        // paused: flat idle line; playing: low frequencies drive the bars
        const v = activeRef.current
          ? data[Math.floor((i / bars) * data.length * 0.75)] / 255
          : 0.06;
        const h = Math.max(2, v * height);
        g.fillRect(i * bw + 1, height - h, bw - 2, h);
      }
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      source.disconnect();
      // keep the shared ctx/analyser alive across lines; closed on unmount
    };
  }, [props.audioElement]);

  // close the shared context when the player unmounts
  useEffect(
    () => () => {
      void ctxRef.current?.close();
      ctxRef.current = null;
      analyserRef.current = null;
    },
    [],
  );

  return (
    <span
      className={styles.wave}
      role="img"
      aria-label={t("memorize.waveform")}
      data-testid="waveform-analyser"
    >
      <canvas ref={canvasRef} width={96} height={28} className={styles.canvas} />
      {props.active && !props.audioElement ? (
        <span className={styles.deviceBars} aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={styles.deviceBar} style={{ animationDelay: `${i * 0.12}s` }} />
          ))}
        </span>
      ) : null}
    </span>
  );
}

export default WaveformAnalyser;
