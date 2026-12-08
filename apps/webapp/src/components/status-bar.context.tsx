import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from "react";

/** Save state of the current page, as shown in the status bar (#290). */
export interface StatusBarSaveState {
  /** a persist-to-server request is in flight */
  saving: boolean;
  /** last persist failed (message shown) */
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

interface StatusBarContextValue {
  saveState: StatusBarSaveState;
  setSaveState: (s: StatusBarSaveState) => void;
  /** right-side slot (e.g. the current Blocking mode) — set by the page */
  modeLabel: ReactNode;
  setModeLabel: (m: ReactNode) => void;
}

const StatusBarContext = createContext<StatusBarContextValue | null>(null);

export function StatusBarProvider(props: PropsWithChildren) {
  const [saveState, setSaveState] = useState<StatusBarSaveState>(DEFAULT_SAVE_STATE);
  const [modeLabel, setModeLabel] = useState<ReactNode>(null);
  const value = useMemo(
    () => ({ saveState, setSaveState, modeLabel, setModeLabel }),
    [saveState, modeLabel],
  );
  return <StatusBarContext.Provider value={value}>{props.children}</StatusBarContext.Provider>;
}

/** Must be called under a StatusBarProvider. */
export function useStatusBar(): StatusBarContextValue {
  const ctx = useContext(StatusBarContext);
  if (!ctx) throw new Error("useStatusBar must be used within a StatusBarProvider");
  return ctx;
}

/**
 * Register the current page's save state into the status bar (#290).
 * Tolerates missing provider (pages also render outside the play layout,
 * e.g. import review steps) — then it is a no-op. Resets on unmount.
 */
export function useRegisterStatusBarSaveState(saveState: StatusBarSaveState): void {
  const ctx = useContext(StatusBarContext);
  const { saving, saveError, lastSavedAt, unsaved } = saveState;
  // keep the setter in a ref: the context value object changes on every
  // saveState update, so depending on `ctx` would re-run this effect in a loop
  const setSaveStateRef = useRef<((s: StatusBarSaveState) => void) | null>(null);
  setSaveStateRef.current = ctx?.setSaveState ?? null;
  useEffect(() => {
    const setSaveState = setSaveStateRef.current;
    if (!setSaveState) return;
    setSaveState({ saving, saveError, lastSavedAt, unsaved });
    return () => setSaveState(DEFAULT_SAVE_STATE);
  }, [saving, saveError, lastSavedAt, unsaved]);
}
