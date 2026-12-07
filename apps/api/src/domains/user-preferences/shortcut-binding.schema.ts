import z from "zod";

export const ShortcutBindingSchema = z.object({
  key: z.string().min(1).max(20),
  ctrl: z.boolean(),
  alt: z.boolean(),
  shift: z.boolean(),
  meta: z.boolean(),
});
