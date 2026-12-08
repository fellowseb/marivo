import { useEffect, useState } from "react";
import {
  MODIFIERS_CHANGED_EVENT,
  getBlockingModifiers,
  type Modifier,
  type ModifierKey,
} from "./blocking-modifiers.lib";

/** Current configurable timeline modifiers, re-rendering on change. */
export function useBlockingModifiers(): Record<ModifierKey, Modifier> {
  const [mods, setMods] = useState(getBlockingModifiers);
  useEffect(() => {
    const onChange = () => setMods(getBlockingModifiers());
    window.addEventListener(MODIFIERS_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(MODIFIERS_CHANGED_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);
  return mods;
}
