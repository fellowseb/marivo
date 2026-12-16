import type { TtsPlayableLine } from "./tts.lib";

/** one line in script order, flattened for the memorization options */
export interface MemorizeLineInput {
  id: string;
  type: "heading" | "freetext" | "chartext";
  text: string;
  /** character ids speaking this line (chartext lines) */
  characters: string[];
}

export interface OutlineEntry {
  lineId: string;
  heading: string;
  headingLevel: number;
}

export interface MemorizeOptions {
  /** null = all characters */
  characterId: string | null;
  /** heading line ids of the selected parts; all outline entries = all parts */
  selectedPartIds: string[];
  randomize: boolean;
  /**
   * "Only cue lines": read only my character's lines and the lines that
   * directly precede them (the cues for my lines).
   */
  onlyCueLines: boolean;
  /** hide the text of my character's lines in the script view */
  hideMyLines: boolean;
}

export const defaultMemorizeOptions = (outline: OutlineEntry[]): MemorizeOptions => ({
  characterId: null,
  selectedPartIds: outline.map((o) => o.lineId),
  randomize: false,
  onlyCueLines: false,
  hideMyLines: false,
});

/**
 * Compute the lines to read aloud for a memorization session (#326):
 * part filter (a line belongs to the part of the last heading above it),
 * then character filter ("my lines", plus the directly preceding line when
 * onlyCueLines), then optional shuffle. Headings are never read aloud.
 */
export function selectMemorizeLines(
  linesInOrder: MemorizeLineInput[],
  outline: OutlineEntry[],
  options: MemorizeOptions,
): TtsPlayableLine[] {
  const selectedParts = new Set(options.selectedPartIds);
  const selectAll = outline.length > 0 && selectedParts.size >= outline.length;

  // part of each line = lineId of the last heading above it (null = front matter)
  const partOf = new Map<string, string | null>();
  let currentHeading: string | null = null;
  for (const line of linesInOrder) {
    if (line.type === "heading") currentHeading = line.id;
    partOf.set(line.id, currentHeading);
  }

  const isMine = (line: MemorizeLineInput) =>
    options.characterId != null &&
    line.type === "chartext" &&
    line.characters.includes(options.characterId);

  const selected: MemorizeLineInput[] = [];
  for (let i = 0; i < linesInOrder.length; i++) {
    const line = linesInOrder[i];
    if (line.type === "heading" || !line.text.trim()) continue;
    const part = partOf.get(line.id) ?? null;
    const partSelected = selectAll || (part != null && selectedParts.has(part));
    if (!partSelected) continue;
    if (options.onlyCueLines && options.characterId != null) {
      // my lines, and the lines that directly precede them (next line is mine)
      const next = linesInOrder[i + 1];
      if (!isMine(line) && !(next && isMine(next))) continue;
    } else if (options.characterId != null && !isMine(line)) {
      continue;
    }
    selected.push(line);
  }

  const playable = selected.map((l) => ({ id: l.id, text: l.text }));
  if (options.randomize) {
    // Fisher-Yates
    for (let i = playable.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [playable[i], playable[j]] = [playable[j], playable[i]];
    }
  }
  return playable;
}

/** line ids whose text should be hidden when "hide my lines" is on */
export function hiddenLineIds(
  linesInOrder: MemorizeLineInput[],
  options: MemorizeOptions,
): Set<string> {
  const ids = new Set<string>();
  if (!options.hideMyLines || options.characterId == null) return ids;
  for (const line of linesInOrder) {
    if (line.type === "chartext" && line.characters.includes(options.characterId)) {
      ids.add(line.id);
    }
  }
  return ids;
}
