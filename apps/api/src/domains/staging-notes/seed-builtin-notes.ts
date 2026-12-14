import { randomUUID } from "node:crypto";
import type { StagingNotesRepository } from "./staging-notes.repository.ts";

/** Build a minimal Editor.js document from [type, data] blocks. */
function editorDoc(blocks: { type: string; data: Record<string, unknown> }[]) {
  return {
    time: Date.now(),
    version: "2.28.2",
    blocks: blocks.map((b) => ({ id: randomUUID(), ...b })),
  };
}

const paragraph = (text: string) => ({ type: "paragraph", data: { text } });
const header1 = (text: string) => ({ type: "header", data: { text, level: 1 } });
const header2 = (text: string) => ({ type: "header", data: { text, level: 2 } });

/** A page document always starts with the title (level-1 header) and the
 * description (paragraph) — both are part of the editable content. */
function pageDoc(title: string, description: string, extra: ReturnType<typeof paragraph>[] = []) {
  return editorDoc([header1(title), paragraph(description), ...extra]);
}

export interface BuiltinCharacter {
  id: string;
  name: string;
}

/**
 * Seeds the builtin staging-notes menu for a freshly created play (#320):
 * Home (usage explanation), Dramaturgy, Characters (+ one subpage per
 * character with Personality / Costumes sections), Lights, Sound effects,
 * and the Archived section (soft deletions, admin-only visibility).
 */
export async function seedBuiltinNotesPages(
  notesRepository: StagingNotesRepository,
  playId: number,
  characters: BuiltinCharacter[],
): Promise<void> {
  await notesRepository.createPage({
    playId,
    title: "Home",
    slug: "home",
    icon: "web",
    description: "How to use the staging notes of this play.",
    content: pageDoc("Home", "How to use the staging notes of this play.", [
      paragraph(
        "Welcome to the staging notes — the knowledge base of the play project. Use the menu on the left to navigate between pages; each entry is a page you can fill in.",
      ),
      paragraph(
        "Pages are saved automatically as you type. Use the undo/redo buttons in the toolbar to revert changes. Admins can create, move and delete pages from the menu.",
      ),
    ]),
  });

  await notesRepository.createPage({
    playId,
    title: "Dramaturgy",
    slug: "dramaturgy",
    icon: "script",
    description: "Analysis of the play: themes, structure, context, sources.",
    content: pageDoc("Dramaturgy", "Analysis of the play: themes, structure, context, sources."),
  });

  const charactersPage = await notesRepository.createPage({
    playId,
    title: "Characters",
    slug: "characters",
    icon: "character",
    description: "One subpage per character of the play.",
    content: pageDoc("Characters", "One subpage per character of the play."),
  });
  for (const character of characters) {
    await notesRepository.createPage({
      playId,
      title: character.name,
      icon: "user",
      description: `Notes about ${character.name}.`,
      parentId: charactersPage.id,
      relatedEntityType: "character",
      relatedEntityId: character.id,
      content: pageDoc(character.name, `Notes about ${character.name}.`, [
        header2("Personality"),
        paragraph(""),
        header2("Costumes"),
        paragraph(""),
      ]),
    });
  }

  await notesRepository.createPage({
    playId,
    title: "Lights",
    slug: "lights",
    icon: "staging",
    description: "Lighting plot, cues and notes.",
    content: pageDoc("Lights", "Lighting plot, cues and notes."),
  });

  await notesRepository.createPage({
    playId,
    title: "Sound effects",
    slug: "sound-effects",
    icon: "voiceRecording",
    description: "Sound cues, levels and notes.",
    content: pageDoc("Sound effects", "Sound cues, levels and notes."),
  });

  await notesRepository.createPage({
    playId,
    title: "Archived",
    slug: "archived",
    icon: "archive",
    description: "Soft-deleted pages (visible to admins only).",
    archived: true,
    content: pageDoc("Archived", "Soft-deleted pages (visible to admins only)."),
  });
}
