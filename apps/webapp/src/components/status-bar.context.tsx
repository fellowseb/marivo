import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import type { StatusBarItemData } from "./status-bar-item.component";

/** Save state reported by one source (a page tab), shown in the status bar (#290). */
export interface StatusBarSaveState {
  /** a persist-to-server request is in flight */
  saving: boolean;
  /** last persist failed (message shown as tooltip) */
  saveError: string | null;
  /** when the project was last persisted to the server */
  lastSavedAt: Date | null;
  /** local changes not persisted yet (e.g. offline) */
  unsaved: boolean;
}

export const DEFAULT_SAVE_STATE: StatusBarSaveState = {
  saving: false,
  saveError: null,
  lastSavedAt: null,
  unsaved: false,
};

/** Aggregate several sources into one global save state (#290): saving/error/unsaved if ANY source has it, latest lastSavedAt wins. */
export function aggregateSaveStates(all: StatusBarSaveState[]): StatusBarSaveState {
  let lastSavedAt: Date | null = null;
  for (const s of all) {
    if (s.lastSavedAt && (!lastSavedAt || s.lastSavedAt > lastSavedAt)) lastSavedAt = s.lastSavedAt;
  }
  return {
    saving: all.some((s) => s.saving),
    saveError: all.find((s) => s.saveError)?.saveError ?? null,
    lastSavedAt,
    unsaved: all.some((s) => s.unsaved),
  };
}

interface StatusBarContextValue {
  /** global save state, aggregated across all registered tabs (#290) */
  saveState: StatusBarSaveState;
  setSaveState: (source: string, s: StatusBarSaveState | null) => void;
  /** mode item shown on the right, next to the save status (e.g. the current Blocking mode) — set by the page */
  modeItem: StatusBarItemData | null;
  setModeItem: (m: StatusBarItemData | null) => void;
}

const StatusBarContext = createContext<StatusBarContextValue | null>(null);

export function StatusBarProvider(props: PropsWithChildren) {
  // one entry per source (tab); the shown state is their aggregate, so the
  // "last saved" is global across all tabs of the play (#290)
  const [sources, setSources] = useState<Record<string, StatusBarSaveState>>({});
  const setSaveState = useCallback((source: string, s: StatusBarSaveState | null) => {
    setSources((prev) => {
      const next = { ...prev };
      if (s) next[source] = s;
      else delete next[source];
      return next;
    });
  }, []);
  const saveState = useMemo(() => aggregateSaveStates(Object.values(sources)), [sources]);
  const [modeItem, setModeItem] = useState<StatusBarItemData | null>(null);
  const value = useMemo(
    () => ({ saveState, setSaveState, modeItem, setModeItem }),
    [saveState, setSaveState, modeItem],
  );
  return <StatusBarContext.Provider value={value}>{props.children}</StatusBarContext.Provider>;
}

/** Like useStatusBar but returns null outside a provider (tests, non-play pages). */
export function useOptionalStatusBar(): StatusBarContextValue | null {
  return useContext(StatusBarContext);
}

/** Must be called under a StatusBarProvider. */
export function useStatusBar(): StatusBarContextValue {
  const ctx = useContext(StatusBarContext);
  if (!ctx) throw new Error("useStatusBar must be used within a StatusBarProvider");
  return ctx;
}

/**
 * Register a source's (tab's) save state into the global status bar (#290).
 * The bar aggregates all registered sources, so the saved status is global
 * across tabs. Tolerates missing provider (pages also render outside the
 * play layout, e.g. import review steps) — then it is a no-op. Unregisters
 * on unmount.
 */
export function useRegisterStatusBarSaveState(source: string, saveState: StatusBarSaveState): void {
  const ctx = useContext(StatusBarContext);
  const { saving, saveError, lastSavedAt, unsaved } = saveState;
  // keep the setter in a ref: the context value object changes on every
  // saveState update, so depending on `ctx` would re-run this effect in a loop
  const setSaveStateRef = useRef<((source: string, s: StatusBarSaveState | null) => void) | null>(
    null,
  );
  setSaveStateRef.current = ctx?.setSaveState ?? null;
  useEffect(() => {
    const setSaveState = setSaveStateRef.current;
    if (!setSaveState) return;
    setSaveState(source, { saving, saveError, lastSavedAt, unsaved });
    return () => setSaveState(source, null);
  }, [source, saving, saveError, lastSavedAt, unsaved]);
}
