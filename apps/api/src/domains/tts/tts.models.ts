import z from "zod";

/** TTS audio cache (#326): one clip per (line, text hash, voice). */
export const TtsClipStatusSchema = z.enum(["pending", "ready", "failed"]);
export type TtsClipStatus = z.infer<typeof TtsClipStatusSchema>;

export const TtsAudioClipSchema = z.object({
  id: z.uuidv4(),
  playId: z.number(),
  lineId: z.uuidv4(),
  /** sha256 hex of the line text at render time */
  textHash: z.string().length(64),
  voice: z.string(),
  bucket: z.string(),
  audioKey: z.string(),
  bytes: z.number().nullable(),
  durationMs: z.number().nullable(),
  status: TtsClipStatusSchema,
  errorMessage: z.string(),
  createdDate: z.date(),
  lastModifiedDate: z.date(),
});
export type TtsAudioClip = z.infer<typeof TtsAudioClipSchema>;

export const TtsProgressSchema = z.object({
  totalLines: z.number(),
  readyLines: z.number(),
  pendingLines: z.number(),
  failedLines: z.number(),
});
export type TtsProgress = z.infer<typeof TtsProgressSchema>;

/**
 * Per-user TTS settings (users.tts_preferences jsonb, #326).
 * `voice` is play-level (plays.tts_voice); here we keep the playback
 * preferences: which engine to use and the playback rate.
 */
export const TtsPreferencesSchema = z.object({
  engine: z.enum(["cloud", "device"]).optional(),
  rate: z.number().min(0.5).max(2).optional(),
});
export type TtsPreferences = z.infer<typeof TtsPreferencesSchema>;

/** one speakable line of a play's script, for the worker render job */
export const TtsPlayLineSchema = z.object({
  lineId: z.uuidv4(),
  text: z.string(),
  lineType: z.enum(["heading", "freetext", "chartext"]),
  characters: z.array(z.uuidv4()),
});
export type TtsPlayLine = z.infer<typeof TtsPlayLineSchema>;

/**
 * a section announcement for the worker render job: the heading's line id
 * with the full heading path text ("Act I Scene 2", Title excluded), so the
 * memorization player can read section changes with the cloud voice (#326)
 */
export const TtsAnnouncementSchema = z.object({
  lineId: z.uuidv4(),
  text: z.string(),
});
export type TtsAnnouncement = z.infer<typeof TtsAnnouncementSchema>;
