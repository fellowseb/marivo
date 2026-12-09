import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  SHORTCUT_ACTIONS,
  bindingFromEvent,
  formatBinding,
  type ShortcutAction,
} from "@marivo/utils";
import Button from "../../components/button.component";
import { useShortcuts } from "./shortcuts.context.tsx";
import {
  MODIFIERS,
  formatModifier,
  setBlockingModifier,
  type Modifier,
  type ModifierKey,
} from "../blocking/blocking-modifiers.lib";
import { useBlockingModifiers } from "../blocking/use-blocking-modifiers";
import styles from "./shortcuts-settings.module.css";

/**
 * Per-user keyboard shortcut editor (#69): lists every action with its
 * current binding; "Rebind" captures the next key press (Escape cancels).
 * If the new binding is already used by another action, the two are swapped.
 */
export function ShortcutsSettings() {
  const { t } = useTranslation("account");
  const { shortcuts, setShortcut, resetShortcuts } = useShortcuts();
  const [rebinding, setRebinding] = useState<ShortcutAction | null>(null);
  const modifiers = useBlockingModifiers();
  const modifierRows: { key: ModifierKey; labelKey: string }[] = [
    { key: "snapBypass", labelKey: "shortcuts.snapBypass" },
    { key: "pinFollowers", labelKey: "shortcuts.pinFollowers" },
  ];

  useEffect(() => {
    if (rebinding === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setRebinding(null);
        return;
      }
      const binding = bindingFromEvent(event);
      if (binding) {
        // swap when the binding is already taken by another action
        const conflict = SHORTCUT_ACTIONS.find(
          (action) =>
            action !== rebinding &&
            shortcuts[action] &&
            formatBinding(shortcuts[action]) === formatBinding(binding),
        );
        if (conflict) {
          setShortcut(conflict, shortcuts[rebinding]);
        }
        setShortcut(rebinding, binding);
      }
      setRebinding(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [rebinding, shortcuts, setShortcut]);

  return (
    <div className={styles.container}>
      <p className={styles.hint}>{t("shortcuts.hint")}</p>
      <ul className={styles.list}>
        {SHORTCUT_ACTIONS.map((action) => (
          <li key={action} className={styles.row}>
            <span className={styles.action}>{t(`shortcuts.actions.${action}`)}</span>
            <span className={styles.binding}>
              <kbd className="kbc-button no-container">{formatBinding(shortcuts[action])}</kbd>
            </span>
            <Button
              variant="discrete"
              size="small"
              active={rebinding === action}
              onClick={() => setRebinding(rebinding === action ? null : action)}
            >
              {rebinding === action ? t("shortcuts.rebinding") : t("shortcuts.rebind")}
            </Button>
          </li>
        ))}
      </ul>
      <h3 className={styles.sectionTitle}>{t("shortcuts.modifiersTitle")}</h3>
      <p className={styles.hint}>{t("shortcuts.modifiersHint")}</p>
      <ul className={styles.list}>
        {modifierRows.map(({ key, labelKey }) => (
          <li key={key} className={styles.row}>
            <span className={styles.action}>{t(labelKey)}</span>
            <select
              className={styles.modifierSelect}
              aria-label={t(labelKey)}
              value={modifiers[key]}
              onChange={(e) => setBlockingModifier(key, e.target.value as Modifier)}
            >
              {MODIFIERS.map((m) => (
                <option key={m} value={m}>
                  {formatModifier(m)}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className={styles.footer}>
        <Button variant="discrete" onClick={resetShortcuts}>
          {t("shortcuts.reset")}
        </Button>
      </div>
    </div>
  );
}

export default ShortcutsSettings;
