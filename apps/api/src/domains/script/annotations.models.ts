import z from "zod";

/**
 * Inline script annotation (#310): attached to a line of a play's script,
 * either to the whole line (startChar/endChar null) or to a word range
 * (char offsets into the line's saved text). Read/write is gated by the
 * annotationsRead / annotationsWrite play-scoped permissions.
 */
export const ScriptAnnotationSchema = z.object({
  id: z.uuidv4(),
  lineId: z.uuidv4(),
  /** char offset of the annotated range start; null = whole line */
  startChar: z.number().int().nonnegative().nullable(),
  /** char offset of the annotated range end (exclusive); null = whole line */
  endChar: z.number().int().positive().nullable(),
  text: z.string().min(1).max(4000),
  authorId: z.number().int().positive(),
  /** username of the author, shown in the bubble (#310) */
  authorName: z.string(),
  createdDate: z.date(),
});

export type ScriptAnnotation = z.infer<typeof ScriptAnnotationSchema>;
