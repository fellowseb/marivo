import { RRule } from "rrule";
import type { EventAttributes } from "ics";
import type { AppRouterOutput } from "@marivo/api";

export type PlanningMeeting = AppRouterOutput["planning"]["listMeetings"]["meetings"][number];
export type PlanningParticipant =
  AppRouterOutput["planning"]["listParticipants"]["participants"][number];

/** one occurrence of a meeting, as consumed by react-big-calendar */
export interface CalendarEvent {
  /** occurrence key: meetingId + occurrence start ISO — used for conflict badges */
  key: string;
  meetingId: string;
  title: string;
  start: Date;
  end: Date;
  meeting: PlanningMeeting;
}

export interface Occurrence {
  start: Date;
  end: Date;
}

/**
 * Expand a meeting into the occurrences overlapping [rangeStart, rangeEnd].
 * Single meetings (no rrule) appear once; recurring ones via their RRULE.
 */
export function expandOccurrences(
  meeting: PlanningMeeting,
  rangeStart: Date,
  rangeEnd: Date,
): Occurrence[] {
  const durationMs = new Date(meeting.endTs).getTime() - new Date(meeting.startTs).getTime();
  const start = new Date(meeting.startTs);
  const end = new Date(meeting.endTs);
  if (!meeting.rrule) {
    // overlap test, not just start-in-range
    if (end.getTime() > rangeStart.getTime() && start.getTime() < rangeEnd.getTime()) {
      return [{ start, end }];
    }
    return [];
  }
  const options = RRule.parseString(meeting.rrule);
  const rule = new RRule({ ...options, dtstart: start });
  return rule.between(rangeStart, rangeEnd, true).map((d) => ({
    start: d,
    end: new Date(d.getTime() + durationMs),
  }));
}

/** all meetings expanded into calendar events for the given range */
export function meetingsToCalendarEvents(
  meetings: PlanningMeeting[],
  rangeStart: Date,
  rangeEnd: Date,
): CalendarEvent[] {
  return meetings.flatMap((meeting) =>
    expandOccurrences(meeting, rangeStart, rangeEnd).map((occ) => ({
      key: `${meeting.id}@${occ.start.toISOString()}`,
      meetingId: meeting.id,
      title: meeting.title,
      start: occ.start,
      end: occ.end,
      meeting,
    })),
  );
}

export interface EventsByTime {
  /** occurrences ending now or later, soonest first */
  upcoming: CalendarEvent[];
  /** occurrences already ended, most recent first */
  past: CalendarEvent[];
}

/**
 * Split occurrences around `now`: an occurrence still in progress counts as
 * upcoming; past is sorted most-recent-first so the list reads chronologically.
 */
export function splitEventsByNow(events: CalendarEvent[], now: Date): EventsByTime {
  const nowMs = now.getTime();
  const upcoming = events
    .filter((e) => e.end.getTime() >= nowMs)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const past = events
    .filter((e) => e.end.getTime() < nowMs)
    .sort((a, b) => b.start.getTime() - a.start.getTime());
  return { upcoming, past };
}

/**
 * Occurrence keys that overlap another meeting sharing at least one
 * participant — used for the (non-blocking) conflict badge (#322).
 */
export function findConflictingOccurrenceKeys(
  meetings: PlanningMeeting[],
  rangeStart: Date,
  rangeEnd: Date,
): Set<string> {
  const occurrences = meetings.flatMap((meeting) =>
    expandOccurrences(meeting, rangeStart, rangeEnd).map((occ) => ({
      ...occ,
      meeting,
      key: `${meeting.id}@${occ.start.toISOString()}`,
    })),
  );
  const conflicted = new Set<string>();
  for (let i = 0; i < occurrences.length; i++) {
    for (let j = i + 1; j < occurrences.length; j++) {
      const a = occurrences[i];
      const b = occurrences[j];
      if (a.meeting.id === b.meeting.id) continue;
      const overlaps = a.end.getTime() > b.start.getTime() && b.end.getTime() > a.start.getTime();
      if (!overlaps) continue;
      const sharedParticipant = a.meeting.participants.some((p) =>
        b.meeting.participants.some((q) => q.userId === p.userId),
      );
      if (sharedParticipant) {
        conflicted.add(a.key);
        conflicted.add(b.key);
      }
    }
  }
  return conflicted;
}

export interface ResponseCounts {
  /** responded positively */
  accepted: number;
  /** responded negatively */
  declined: number;
  /** invited/optional but no response yet */
  pending: number;
}

/**
 * RSVP tallies for the side-panel cards: 'accepted' = positive, 'declined' =
 * negative, 'invited'/'optional' = not responded yet.
 */
export function countParticipantResponses(participants: { status: string }[]): ResponseCounts {
  const counts: ResponseCounts = { accepted: 0, declined: 0, pending: 0 };
  for (const p of participants) {
    if (p.status === "accepted") counts.accepted++;
    else if (p.status === "declined") counts.declined++;
    else counts.pending++;
  }
  return counts;
}

/** ics date-time tuple: [year, month, day, hour, minute] in UTC */
export function toIcsDate(d: Date): [number, number, number, number, number] {
  return [
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
  ];
}

/** meetings as ics EventAttributes (RRULE carried over for recurring ones) */
export function meetingsToIcsEvents(meetings: PlanningMeeting[]): EventAttributes[] {
  return meetings.map((m) => ({
    title: m.title,
    start: toIcsDate(new Date(m.startTs)),
    end: toIcsDate(new Date(m.endTs)),
    location: m.location || undefined,
    description: m.description || undefined,
    recurrenceRule: m.rrule ?? undefined,
    status: "CONFIRMED",
    busyStatus: "BUSY",
  }));
}

/** "YYYY-MM-DDTHH:mm" for <input type="datetime-local">, in local time */
export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** parse a datetime-local value as a local-time Date */
export function fromLocalInputValue(value: string): Date {
  return new Date(value);
}

/** trigger a browser download of a text file (ICS export) */
export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
