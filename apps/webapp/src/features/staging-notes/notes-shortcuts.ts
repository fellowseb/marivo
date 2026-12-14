/**
 * Notion-style markdown shortcut: a paragraph whose text starts with "- "
 * becomes an unordered list item. Editor.js core does no inline conversion
 * (the list tool only converts pasted markdown), so the editor detects the
 * trigger on input and swaps the block here.
 */

/** contenteditable renders trailing/multiple spaces as &nbsp; — normalize them */
export function normalizeEditableText(text: string): string {
  return text.replace(/\u00a0/g, " ");
}

/**
 * Returns the list item text when a paragraph's text starts with the "- "
 * trigger ("- " → "", "- hello" → "hello"), null otherwise.
 */
export function dashListItemText(text: string): string | null {
  const normalized = normalizeEditableText(text);
  return normalized.startsWith("- ") ? normalized.slice(2) : null;
}
