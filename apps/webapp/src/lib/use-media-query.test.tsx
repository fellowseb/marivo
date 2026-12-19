import { describe, it, expect, afterEach, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useMediaQuery, MOBILE_QUERY } from "./use-media-query";

// issue 325: drive useMediaQuery with a controllable matchMedia stub.

type ChangeListener = (event: { matches: boolean }) => void;

function stubMatchMedia(initialMatches: boolean) {
  const listeners = new Set<ChangeListener>();
  let matches = initialMatches;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      media: query,
      get matches() {
        return matches;
      },
      addEventListener: (_type: string, listener: ChangeListener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: ChangeListener) => listeners.delete(listener),
    }),
  });
  return {
    setMatches(next: boolean) {
      matches = next;
      for (const listener of listeners) listener({ matches: next });
    },
  };
}

function Probe(props: { query: string }) {
  const matches = useMediaQuery(props.query);
  return <div data-testid="probe">{matches ? "yes" : "no"}</div>;
}

describe("useMediaQuery", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: undefined });
  });

  it("returns the current matchMedia state", () => {
    stubMatchMedia(true);
    render(<Probe query={MOBILE_QUERY} />);
    expect(screen.getByTestId("probe").textContent).toBe("yes");
  });

  it("reacts to change events", () => {
    const stub = stubMatchMedia(false);
    render(<Probe query={MOBILE_QUERY} />);
    expect(screen.getByTestId("probe").textContent).toBe("no");
    act(() => stub.setMatches(true));
    expect(screen.getByTestId("probe").textContent).toBe("yes");
    act(() => stub.setMatches(false));
    expect(screen.getByTestId("probe").textContent).toBe("no");
  });

  it("returns false when matchMedia is unavailable", () => {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: undefined });
    render(<Probe query={MOBILE_QUERY} />);
    expect(screen.getByTestId("probe").textContent).toBe("no");
  });

  it("unsubscribes on unmount", () => {
    const stub = stubMatchMedia(false);
    const { unmount } = render(<Probe query={MOBILE_QUERY} />);
    unmount();
    // must not throw when the query flips after unmount
    act(() => stub.setMatches(true));
  });
});
