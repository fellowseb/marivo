import { describe, it, expect, beforeEach, vi } from "vitest";
import type { BeforeInstallPromptEvent, InstallState } from "./pwa.lib";

// issue 325: the module keeps install state in module scope, so each test
// re-imports a fresh copy via vi.resetModules().
async function freshLib(): Promise<typeof import("./pwa.lib")> {
  vi.resetModules();
  return import("./pwa.lib");
}

function fakeBeforeInstallPrompt(outcome: "accepted" | "dismissed"): BeforeInstallPromptEvent {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as BeforeInstallPromptEvent;
  event.prompt = vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

function lastState(lib: typeof import("./pwa.lib")): InstallState {
  return lib.getInstallState();
}

describe("pwa install prompt state", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("starts with no install available and not installed", async () => {
    const lib = await freshLib();
    expect(lastState(lib)).toEqual({ canInstall: false, installed: false });
  });

  it("captures beforeinstallprompt and prevents the default mini-infobar", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    const event = fakeBeforeInstallPrompt("accepted");
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(lastState(lib).canInstall).toBe(true);
  });

  it("notifies subscribers when the prompt is captured", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    const listener = vi.fn();
    lib.subscribeInstallState(listener);
    window.dispatchEvent(fakeBeforeInstallPrompt("accepted"));
    expect(listener).toHaveBeenCalled();
  });

  it("promptInstall returns unavailable when no prompt was captured", async () => {
    const lib = await freshLib();
    await expect(lib.promptInstall()).resolves.toBe("unavailable");
  });

  it("promptInstall accepted marks the app installed and consumes the prompt", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    const event = fakeBeforeInstallPrompt("accepted");
    window.dispatchEvent(event);
    await expect(lib.promptInstall()).resolves.toBe("accepted");
    expect(event.prompt).toHaveBeenCalled();
    expect(lastState(lib)).toEqual({ canInstall: false, installed: true });
  });

  it("promptInstall dismissed keeps the app not installed", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    window.dispatchEvent(fakeBeforeInstallPrompt("dismissed"));
    await expect(lib.promptInstall()).resolves.toBe("dismissed");
    expect(lastState(lib)).toEqual({ canInstall: false, installed: false });
  });

  it("appinstalled marks the app installed and clears the prompt", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    window.dispatchEvent(fakeBeforeInstallPrompt("dismissed"));
    expect(lastState(lib).canInstall).toBe(true);
    window.dispatchEvent(new Event("appinstalled"));
    expect(lastState(lib)).toEqual({ canInstall: false, installed: true });
  });

  it("unsubscribing stops notifications", async () => {
    const lib = await freshLib();
    lib.initPwaInstallPrompt();
    const listener = vi.fn();
    const unsubscribe = lib.subscribeInstallState(listener);
    unsubscribe();
    window.dispatchEvent(fakeBeforeInstallPrompt("accepted"));
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("isRunningStandalone", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns false when no standalone display mode matches", async () => {
    const lib = await freshLib();
    expect(lib.isRunningStandalone()).toBe(false);
  });

  it("returns true when matchMedia reports standalone display mode", async () => {
    const lib = await freshLib();
    vi.stubGlobal("matchMedia", undefined);
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query === "(display-mode: standalone)",
        media: query,
      }),
    });
    expect(lib.isRunningStandalone()).toBe(true);
    Object.defineProperty(window, "matchMedia", { configurable: true, value: undefined });
  });
});

describe("registerServiceWorker", () => {
  it("does not register outside production or without serviceWorker support", async () => {
    const lib = await freshLib();
    // jsdom has no navigator.serviceWorker and tests run with PROD=false: must not throw.
    expect(() => lib.registerServiceWorker()).not.toThrow();
  });
});
