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
