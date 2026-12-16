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
  /** the one character the session focuses on (memorization is per-character) */
  characterId: string;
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

export const defaultMemorizeOptions = (
  outline: OutlineEntry[],
  characterId: string,
): MemorizeOptions => ({
  characterId,
  selectedPartIds: outline.map((o) => o.lineId),
  randomize: false,
  onlyCueLines: false,
  hideMyLines: false,
});

/**
 * Compute the lines of a memorization session (#326): part filter (a line
 * belongs to the part of the last heading above it), then — only when
 * onlyCueLines is on — restricted to my lines and the lines directly
 * preceding them. Headings are never in the session.
 *
 * Each line gets a `spoken` flag: lines of the selected character are NOT
 * read aloud — the player pauses on them long enough for the user to say
 * them. All other lines (the "cue lines" of every character) are spoken.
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
    line.type === "chartext" && line.characters.includes(options.characterId);

  // only cue lines (character text) are ever read or paused on — headings
  // and free text (stage directions) are excluded from the session (#326)
  const cueLines = linesInOrder.filter((l) => l.type === "chartext" && l.text.trim());

  const selected: MemorizeLineInput[] = [];
  for (let i = 0; i < cueLines.length; i++) {
    const line = cueLines[i];
    const part = partOf.get(line.id) ?? null;
    const partSelected = selectAll || (part != null && selectedParts.has(part));
    if (!partSelected) continue;
    if (options.onlyCueLines) {
      // my lines, and the cue line that directly precedes them (next cue is mine)
      const next = cueLines[i + 1];
      if (!isMine(line) && !(next && isMine(next))) continue;
    }
    selected.push(line);
  }

  const playable = selected.map((l) => ({ id: l.id, text: l.text, spoken: !isMine(l) }));
  if (options.randomize) {
    if (options.onlyCueLines) {
      // shuffle PAIRS {preceding cue line, my line}, keeping each pair in
      // sequence (cue first, then the line to say) — never split a pair
      const pairs: TtsPlayableLine[][] = [];
      let current: TtsPlayableLine[] = [];
      for (const line of playable) {
        current.push(line);
        if (line.spoken === false) {
          pairs.push(current);
          current = [];
        }
      }
      if (current.length) pairs.push(current); // trailing cue without a mine
      for (let i = pairs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
      }
      return pairs.flat();
    }
    // Fisher-Yates over individual lines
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
  if (!options.hideMyLines) return ids;
  for (const line of linesInOrder) {
    if (line.type === "chartext" && line.characters.includes(options.characterId)) {
      ids.add(line.id);
    }
  }
  return ids;
}
