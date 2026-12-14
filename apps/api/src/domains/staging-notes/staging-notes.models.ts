import z from "zod";

/** Editor.js document stored as jsonb: keep the schema loose (blocks are
 * heterogeneous), we only rely on `blocks` being an array. */
export const EditorJsDocumentSchema = z.looseObject({
  time: z.number().optional(),
  version: z.string().optional(),
  blocks: z.array(z.record(z.string(), z.unknown())),
});

export const StagingNotePageSchema = z.object({
  id: z.uuidv4(),
  playId: z.number(),
  slug: z.string(),
  title: z.string(),
  icon: z.string(),
  description: z.string(),
  parentId: z.uuidv4().nullable(),
  position: z.number(),
  archived: z.boolean(),
  content: EditorJsDocumentSchema,
  relatedEntityType: z.string().nullable(),
  relatedEntityId: z.string().nullable(),
  lastModifiedDate: z.date(),
  createdDate: z.date(),
});

export type StagingNotePage = z.infer<typeof StagingNotePageSchema>;

/** Menu entry: page metadata without the heavy content. */
export const StagingNoteMenuEntrySchema = StagingNotePageSchema.omit({ content: true });
export type StagingNoteMenuEntry = z.infer<typeof StagingNoteMenuEntrySchema>;

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Ids of archived pages plus all their descendants: archiving moves a page
 * under the "Archived" section, so its whole subtree is hidden from
 * non-admins (they never see the Archived section).
 */
export function archivedSubtreeIds(
  pages: { id: string; parentId: string | null; archived: boolean }[],
): Set<string> {
  const hidden = new Set<string>();
  const byParent = new Map<string, string[]>();
  for (const p of pages) {
    if (p.archived) hidden.add(p.id);
    if (p.parentId) {
      const arr = byParent.get(p.parentId) ?? [];
      arr.push(p.id);
      byParent.set(p.parentId, arr);
    }
  }
  const queue = [...hidden];
  while (queue.length > 0) {
    const id = queue.pop()!;
    for (const childId of byParent.get(id) ?? []) {
      if (!hidden.has(childId)) {
        hidden.add(childId);
        queue.push(childId);
      }
    }
  }
  return hidden;
}

/** Turn a title into a URL slug (lowercase, accents stripped, dashes). */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return slug.length > 0 ? slug : "page";
}
