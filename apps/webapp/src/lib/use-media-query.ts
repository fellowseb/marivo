import { useSyncExternalStore } from "react";

// issue 325: React binding for CSS media queries (mobile layouts).

const subscribeCache = new Map<string, (listener: () => void) => () => void>();

function getSubscribe(query: string): (listener: () => void) => () => void {
  let subscribe = subscribeCache.get(query);
  if (!subscribe) {
    subscribe = (listener) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", listener);
      return () => mql.removeEventListener("change", listener);
    };
    subscribeCache.set(query, subscribe);
  }
  return subscribe;
}

function getSnapshot(query: string): boolean {
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia(query).matches;
}

/** Live boolean for a media query, e.g. useMediaQuery("(max-width: 760px)"). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    getSubscribe(query),
    () => getSnapshot(query),
    // server snapshot: no matchMedia there
    () => false,
  );
}

/** Shared breakpoint for "phone" layouts (issue 325). */
export const MOBILE_QUERY = "(max-width: 760px)";
