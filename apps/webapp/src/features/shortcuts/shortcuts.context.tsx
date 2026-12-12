import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  DEFAULT_SHORTCUTS,
  parseShortcuts,
  type ShortcutAction,
  type ShortcutBinding,
  type ShortcutsMap,
} from "@marivo/utils";
import { useTRPC } from "../../trpc.ts";
import { safeSetItem } from "../../lib/safe-storage";

export const SHORTCUTS_STORAGE_KEY = "marivo-shortcuts";

function readStoredShortcuts(): ShortcutsMap {
  try {
    return parseShortcuts(JSON.parse(window.localStorage.getItem(SHORTCUTS_STORAGE_KEY) ?? "null"));
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

function storeShortcuts(shortcuts: ShortcutsMap): void {
  try {
    safeSetItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(shortcuts));
  } catch {
    // storage unavailable (private mode etc.): the bindings stay session-only
  }
}

interface ShortcutsContextValue {
  shortcuts: ShortcutsMap;
  setShortcut: (action: ShortcutAction, binding: ShortcutBinding) => void;
  resetShortcuts: () => void;
}

const ShortcutsContext = createContext<ShortcutsContextValue | null>(null);

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  const [shortcuts, setShortcutsState] = useState<ShortcutsMap>(() => readStoredShortcuts());
  const { isSignedIn } = useAuth();
  const trpc = useTRPC();

  const { data: storedShortcuts } = useQuery({
    ...trpc.userPreferences.getShortcuts.queryOptions(),
    enabled: isSignedIn === true,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (storedShortcuts?.shortcuts) {
      const parsed = parseShortcuts(storedShortcuts.shortcuts);
      setShortcutsState(parsed);
      storeShortcuts(parsed);
    }
  }, [storedShortcuts]);

  const { mutateAsync: saveShortcuts } = useMutation(
    trpc.userPreferences.setShortcuts.mutationOptions(),
  );

  const applyShortcuts = useCallback(
    (next: ShortcutsMap) => {
      setShortcutsState(next);
      storeShortcuts(next);
      if (isSignedIn) {
        saveShortcuts({ shortcuts: next }).catch(() => {
          // the bindings stay applied locally even if persisting fails
        });
      }
    },
    [isSignedIn, saveShortcuts],
  );

  const setShortcut = useCallback(
    (action: ShortcutAction, binding: ShortcutBinding) => {
      setShortcutsState((prev) => {
        const next = { ...prev, [action]: binding };
        storeShortcuts(next);
        if (isSignedIn) {
          saveShortcuts({ shortcuts: { [action]: binding } }).catch(() => {});
        }
        return next;
      });
    },
    [isSignedIn, saveShortcuts],
  );

  const resetShortcuts = useCallback(() => {
    applyShortcuts(DEFAULT_SHORTCUTS);
  }, [applyShortcuts]);

  return (
    <ShortcutsContext.Provider value={{ shortcuts, setShortcut, resetShortcuts }}>
      {children}
    </ShortcutsContext.Provider>
  );
}

export function useShortcuts(): ShortcutsContextValue {
  const context = useContext(ShortcutsContext);
  if (!context) {
    throw new Error("useShortcuts must be used within a ShortcutsProvider");
  }
  return context;
}
