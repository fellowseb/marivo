import { useEffect, useRef, useState } from "react";

/** Cubic in-out easing: slow start, slow end, exact at both ends. */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export interface AnimatedOrientationOptions {
  /** total duration of the transition in ms (default 450) */
  durationMs?: number;
}

/**
 * Smoothly animates a numeric angle towards its target (#330): the 3D camera
 * yaw eases from the currently displayed value to the new one instead of
 * jumping, so an orientation switch reads as a camera move. Each animation
 * frame yields an intermediate angle that the caller re-projects with.
 *
 * - Interruptions (target changes mid-flight) start from the current value.
 * - Honors `prefers-reduced-motion: reduce` by jumping straight to the target.
 */
export function useAnimatedOrientation(
  targetDeg: number,
  { durationMs = 450 }: AnimatedOrientationOptions = {},
): number {
  const [displayedDeg, setDisplayedDeg] = useState(targetDeg);
  // mirror of the displayed value inside the animation loop, so an
  // interrupted transition resumes from the exact current angle
  const displayedRef = useRef(targetDeg);

  useEffect(() => {
    const from = displayedRef.current;
    if (from === targetDeg) return;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || durationMs <= 0) {
      displayedRef.current = targetDeg;
      setDisplayedDeg(targetDeg);
      return;
    }
    let raf = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / durationMs);
      const value = from + (targetDeg - from) * easeInOutCubic(t);
      displayedRef.current = value;
      setDisplayedDeg(value);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        // land exactly on the target (no floating-point drift)
        displayedRef.current = targetDeg;
        setDisplayedDeg(targetDeg);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [targetDeg, durationMs]);

  return displayedDeg;
}
