/**
 * Whether a keyboard event target is a place where the user is typing (or a
 * modal is open): global shortcuts must NOT fire there (#69).
 */
export function isShortcutSuppressedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const contentEditable = target.getAttribute("contenteditable");
  if (target.isContentEditable || (contentEditable !== null && contentEditable !== "false")) {
    return true;
  }
  if (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return true;
  if (target.closest('[role="dialog"]')) return true;
  return false;
}
