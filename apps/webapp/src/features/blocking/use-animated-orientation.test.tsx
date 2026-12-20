import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { easeInOutCubic, useAnimatedOrientation } from "./use-animated-orientation";

function Probe({ target, durationMs = 100 }: { target: number; durationMs?: number }) {
  const value = useAnimatedOrientation(target, { durationMs });
  return <output data-testid="value">{value.toFixed(4)}</output>;
}

function readValue(): number {
  return Number(screen.getByTestId("value").textContent);
}

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("easeInOutCubic", () => {
  it("is exact at both ends and symmetric around the middle", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
  });

  it("is monotonically increasing on [0, 1]", () => {
    let previous = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(previous);
      previous = v;
    }
  });
});

describe("useAnimatedOrientation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    // jsdom has no matchMedia: remove the stub so other tests see the
    // same (undefined) environment as before
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("returns the target initially and does not move when it is unchanged", () => {
    const { rerender } = render(<Probe target={0} />);
    expect(readValue()).toBe(0);
    rerender(<Probe target={0} />);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(readValue()).toBe(0);
  });

  it("eases through intermediate angles and lands exactly on the target", () => {
    const { rerender } = render(<Probe target={0} />);
    rerender(<Probe target={90} />);
    // first frame only establishes the start timestamp
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(readValue()).toBe(0);
    // mid-flight: strictly between the ends
    act(() => {
      vi.advanceTimersByTime(32);
    });
    const mid = readValue();
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(90);
    // the animation is monotonic
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(readValue()).toBeGreaterThan(mid);
    // completion: exact target, no drift
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(readValue()).toBe(90);
  });

  it("jumps straight to the target when prefers-reduced-motion is set", () => {
    stubMatchMedia(true);
    const { rerender } = render(<Probe target={0} />);
    rerender(<Probe target={90} />);
    expect(readValue()).toBe(90);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(readValue()).toBe(90);
  });

  it("resumes from the current angle when the target changes mid-flight", () => {
    const { rerender } = render(<Probe target={0} />);
    rerender(<Probe target={90} />);
    act(() => {
      vi.advanceTimersByTime(48);
    });
    const mid = readValue();
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(90);
    // reverse direction mid-flight: no snap, the value continues from mid
    rerender(<Probe target={0} />);
    expect(readValue()).toBeCloseTo(mid, 3);
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(readValue()).toBeCloseTo(mid, 3);
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(readValue()).toBeLessThan(mid);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(readValue()).toBe(0);
  });
});
