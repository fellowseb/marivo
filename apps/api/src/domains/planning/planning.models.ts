import z from "zod";

/** Kind of meeting/rehearsal (#322). */
export const MeetingTypeSchema = z.enum([
  "rehearsal",
  "read-through",
  "tech",
  "dress",
  "performance",
  "meeting",
  "other",
]);
export type MeetingType = z.infer<typeof MeetingTypeSchema>;

// 'invited'/'optional' = invite kind, no response yet; 'accepted'/'declined' = RSVP response
export const MeetingParticipantStatusSchema = z.enum([
  "invited",
  "optional",
  "accepted",
  "declined",
]);
export type MeetingParticipantStatus = z.infer<typeof MeetingParticipantStatusSchema>;

export const MeetingParticipantSchema = z.object({
  meetingId: z.uuidv4(),
  userId: z.number(),
  username: z.string(),
  status: MeetingParticipantStatusSchema,
});
export type MeetingParticipant = z.infer<typeof MeetingParticipantSchema>;

export const MeetingSchema = z.object({
  id: z.uuidv4(),
  playId: z.number(),
  title: z.string(),
  type: MeetingTypeSchema,
  /** UTC instants (timestamptz); displayed client-side in the viewer's timezone */
  startTs: z.date(),
  endTs: z.date(),
  location: z.string(),
  description: z.string(),
  /** RRULE string for recurring meetings; null = single occurrence */
  rrule: z.string().nullable(),
  /** optional anchor to a script line (act/scene start) */
  scriptLineId: z.uuidv4().nullable(),
  createdBy: z.number(),
  lastModifiedDate: z.date(),
  createdDate: z.date(),
});
export type Meeting = z.infer<typeof MeetingSchema>;

export const MeetingWithParticipantsSchema = MeetingSchema.extend({
  participants: z.array(MeetingParticipantSchema),
});
export type MeetingWithParticipants = z.infer<typeof MeetingWithParticipantsSchema>;
