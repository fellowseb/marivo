import type { LineContents } from "./script-state";
import type {
  LineEditableContent,
  LineContent,
  Line,
  LineInfo,
  HeadingLineContent,
} from "./script.models";

function displayDirection(direction: string) {
  return direction.substring(1, direction.length - 1);
}

export function highlightDirections(lineText: string) {
  return lineText.replaceAll(
    /\(\(.*\)\)/g,
    (direction) => `<em>${displayDirection(direction)}</em>`,
  );
}

export function handleDirections(lineText: string): [string, string] {
  const res = /^\s*\(\((.*)\)\)\s*\n/.exec(lineText);
  if (!res || res.length === 0) {
    return ["", highlightDirections(lineText)];
  }
  const direction = res[0].trim();
  return [
    displayDirection(direction),
    highlightDirections(lineText.substring(res.index + res[0].length)),
  ];
}

export function printCharacterName(characters: { [charId: string]: string }) {
  return (charId: string) => {
    // Special case
    if (charId === "ALL") {
      return "ALL";
    }
    return characters[charId];
  };
}

function areArraysEqual<T>(lhs: T[], rhs: T[]) {
  return lhs.length === rhs.length && lhs.every((v) => rhs.includes(v));
}

export function isLineEditableContentSameAsPrevious(
  editableContent: LineEditableContent,
  previous: LineContent,
) {
  const commonsEqual =
    previous.text === editableContent.text && previous.deleted === editableContent.deleted;
  return (
    commonsEqual &&
    ((editableContent.lineType === "chartext" &&
      previous.lineType === "chartext" &&
      areArraysEqual(editableContent.characters, previous.characters)) ||
      (editableContent.lineType === "heading" &&
        previous.lineType === "heading" &&
        editableContent.headingLevel === previous.headingLevel))
  );
}

export function replaceBreaklines(lineText: string) {
  return lineText.replaceAll("\n", "<br/>");
}

/**
 * Token indexes (in the `text.split(/(\s+)/)` array) of the actual words of
 * a line: tokens containing at least one letter or digit. Solitary
 * punctuation ("—", "…", standalone ","...) is NOT a word and is excluded
 * from the reading process (#269).
 */
function wordTokenIndexes(text: string): number[] {
  const tokens = text.split(/(\s+)/);
  const indexes: number[] = [];
  tokens.forEach((token, i) => {
    if (/[\p{L}\p{N}]/u.test(token)) indexes.push(i);
  });
  return indexes;
}

/**
 * Index of the word currently being read (0-based, among actual words —
 * solitary punctuation excluded) for a line at the given reading progress,
 * or null when no word has been read yet (#269).
 */
/** Number of actual words of a line (solitary punctuation excluded, #269). */
export function readWordCount(text: string): number {
  return wordTokenIndexes(text).length;
}

export function currentReadWordIndex(text: string, progress: number): number | null {
  const words = wordTokenIndexes(text);
  if (words.length === 0) return null;
  const readWords = Math.min(words.length, Math.max(0, Math.ceil(progress * words.length)));
  return readWords > 0 ? readWords - 1 : null;
}

/**
 * Wrap ONLY the word currently being read in a highlight span, for the
 * word-level reading indicator (#269) — previous words stay plain, solitary
 * punctuation is never wrapped on its own. Whitespace tokens are kept as-is
 * so layout is unchanged. The input is injected as HTML downstream (same
 * trust level as the raw line text).
 */
export function highlightCurrentWord(text: string, progress: number, className: string): string {
  const wordIndex = currentReadWordIndex(text, progress);
  if (wordIndex === null) return text;
  const tokens = text.split(/(\s+)/);
  const tokenIndex = wordTokenIndexes(text)[wordIndex];
  return tokens
    .map((token, i) => (i === tokenIndex ? `<span class="${className}">${token}</span>` : token))
    .join("");
}

/**
 * Nullable variant of the display-content lookup: returns the content that
 * would be displayed for a line, or null when the line has no resolvable
 * content (no draft, no non-deleted version) — e.g. after its only version
 * was deleted. Never throws (#275).
 */
export function findLineContentForDisplay(
  line: Line,
  lineContents: Map<string, LineContent>,
  lineToContents: Map<string, LineContents>,
): LineContent | null {
  const { id } = line;
  const draftContent = lineContents.get(id);
  if (draftContent) return draftContent;
  const contents = lineToContents.get(id);
  if (!contents) return null;
  const presentVersions = contents.versions.filter(Boolean).reverse().slice();
  return (
    presentVersions
      .map((contentId) => lineContents.get(contentId))
      .find((versionContent) => versionContent && !versionContent.deleted) ?? null
  );
}

/**
 * Whether saving this draft content means REMOVING the line: a draft marked
 * deleted must be persisted via deleteLine, not saveLineContent (whose API
 * schema has no `deleted` field) (#277).
 */
export function isDeletionDraft(content: LineContent | undefined | null): boolean {
  return Boolean(content && content.type === "draft" && content.deleted);
}

export function getLineContentForDisplayWithInfo(
  line: Line,
  lineContents: Map<string, LineContent>,
  lineToContents: Map<string, LineContents>,
): [LineContent, LineInfo] {
  let content;
  const { id } = line;
  // Check for presence of a draft content item
  const draftContent = lineContents.get(id);
  if (draftContent) {
    content = draftContent;
  }
  const contents = lineToContents.get(id);
  let hasSharedDraft = false;
  let hasPreviousVersions = false;
  let isNewUnsaved = false;
  // Check for prensence of versionned content items
  if (contents) {
    const { versions, sharedDrafts } = contents;
    const presentVersions = versions.filter(Boolean).reverse().slice();
    if (!content) {
      const latestVersionContent = presentVersions
        .map((contentId) => lineContents.get(contentId))
        .find((versionContent) => versionContent && !versionContent.deleted);
      if (latestVersionContent) {
        content = latestVersionContent;
      }
    }
    hasSharedDraft = sharedDrafts.length > 0;
    hasPreviousVersions = presentVersions.length > 1;
    isNewUnsaved = presentVersions.length === 0;
  }
  if (!content) {
    throw new Error("No line content found");
  }
  return [
    content,
    {
      hasDraft: !!draftContent,
      hasSharedDraft,
      hasPreviousVersions,
      isNewUnsaved,
    },
  ];
}

export function getLineSharedDrafts(
  line: Line,
  lineContents: Map<string, LineContent>,
  lineToContents: Map<string, LineContents>,
): LineContent[] {
  const { id } = line;
  const contents = lineToContents.get(id);
  return contents
    ? contents.sharedDrafts.map((contentId) => {
        return lineContents.get(contentId)!;
      })
    : [];
}

export function getLinePreviousVersions(
  line: Line,
  lineContents: Map<string, LineContent>,
  lineToContents: Map<string, LineContents>,
): LineContent[] {
  const { id } = line;
  const contents = lineToContents.get(id);
  const previousVersions = contents?.versions.filter(Boolean).reverse().slice(1);
  return contents
    ? (previousVersions?.map((contentId) => {
        return lineContents.get(contentId)!;
      }) ?? [])
    : [];
}

export function buildScriptOutline(
  linesOrder: string[],
  lines: Map<string, Line>,
  lineContents: Map<string, LineContent>,
  lineToContents: Map<string, LineContents>,
) {
  return linesOrder.reduce(
    (acc, curr) => {
      const line = lines.get(curr);
      if (!line || line.type !== "heading") {
        return acc;
      }
      // a heading with no resolvable content (e.g. its only version was
      // deleted) must not crash the reducer — just omit it (#275)
      const lineContent = findLineContentForDisplay(line, lineContents, lineToContents);
      if (!lineContent || lineContent.deleted) {
        return acc;
      }
      const headingContent = lineContent as HeadingLineContent;
      return acc.concat({
        lineId: line.id,
        heading: headingContent.text,
        headingLevel: headingContent.headingLevel,
      });
    },
    [] as { lineId: string; heading: string; headingLevel: number }[],
  );
}
