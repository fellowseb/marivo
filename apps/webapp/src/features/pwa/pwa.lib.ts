import { useSyncExternalStore } from "react";
import { logger } from "../../lib/logger";

// issue 325: PWA plumbing — service worker registration + install prompt state.

/** Minimal shape of the non-standard BeforeInstallPromptEvent. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface InstallState {
  /** A captured beforeinstallprompt is available and not yet used. */
  canInstall: boolean;
  /** The app was installed (appinstalled fired or the prompt was accepted). */
  installed: boolean;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
// Cached snapshot: useSyncExternalStore requires getSnapshot to return a
// referentially stable value between changes.
let snapshot: InstallState = { canInstall: false, installed: false };

function emit(): void {
  snapshot = { canInstall: deferredPrompt !== null, installed };
  for (const listener of listeners) listener();
}

function getSnapshot(): InstallState {
  return snapshot;
}

export function subscribeInstallState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallState(): InstallState {
  return getSnapshot();
}

/** Capture the browser install prompt so we can trigger it from our own button. */
export function initPwaInstallPrompt(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferredPrompt = null;
    emit();
  });
}

export type InstallPromptOutcome = "accepted" | "dismissed" | "unavailable";

export async function promptInstall(): Promise<InstallPromptOutcome> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return "unavailable";
  deferredPrompt = null;
  emit();
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  if (choice.outcome === "accepted") {
    installed = true;
  }
  emit();
  return choice.outcome;
}

/** Hook: true while the install button should be shown (prompt available, not installed). */
export function useInstallButtonVisible(): boolean {
  const state = useSyncExternalStore(subscribeInstallState, getInstallState);
  return state.canInstall && !state.installed && !isRunningStandalone();
}

/** True when the app is already running as an installed PWA. */
export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches
  ) {
    return true;
  }
  // iOS Safari
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Register the offline service worker (production builds only, so dev stays clean). */
export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in window.navigator)) return;
  if (!import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    window.navigator.serviceWorker.register("/sw.js").catch((error) => {
      logger.error("service worker registration failed", { error });
    });
  });
}
