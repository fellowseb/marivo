import { describe, it, expect } from "vitest";
import {
  countParticipantResponses,
  expandOccurrences,
  meetingsToCalendarEvents,
  findConflictingOccurrenceKeys,
  meetingsToIcsEvents,
  splitEventsByNow,
  toIcsDate,
  toLocalInputValue,
  fromLocalInputValue,
  type PlanningMeeting,
} from "./planning-events.lib";

function makeMeeting(overrides: Partial<PlanningMeeting>): PlanningMeeting {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    playId: 1,
    title: "Rehearsal",
    type: "rehearsal",
    startTs: new Date("2026-12-20T18:00:00Z"),
    endTs: new Date("2026-12-20T20:00:00Z"),
    location: "",
    description: "",
    rrule: null,
    scriptLineId: null,
    createdBy: 1,
    lastModifiedDate: new Date(0),
    createdDate: new Date(0),
    participants: [],
    ...overrides,
  } as PlanningMeeting;
}

const RANGE_START = new Date("2026-12-01T00:00:00Z");
const RANGE_END = new Date("2027-01-31T23:59:59Z");

describe("expandOccurrences", () => {
  it("single meeting inside the range appears once", () => {
    const occ = expandOccurrences(makeMeeting({}), RANGE_START, RANGE_END);
    expect(occ).toHaveLength(1);
    expect(occ[0].start.toISOString()).toBe("2026-12-20T18:00:00.000Z");
    expect(occ[0].end.toISOString()).toBe("2026-12-20T20:00:00.000Z");
  });

  it("single meeting outside the range is not expanded", () => {
    const occ = expandOccurrences(
      makeMeeting({
        startTs: new Date("2027-06-01T18:00:00Z"),
        endTs: new Date("2027-06-01T20:00:00Z"),
      }),
      RANGE_START,
      RANGE_END,
    );
    expect(occ).toHaveLength(0);
  });

  it("recurring meeting expands via RRULE with the original duration", () => {
    const occ = expandOccurrences(
      makeMeeting({ rrule: "FREQ=WEEKLY;COUNT=4" }),
      RANGE_START,
      RANGE_END,
    );
    expect(occ).toHaveLength(4);
    expect(occ[1].start.toISOString()).toBe("2026-12-27T18:00:00.000Z");
    expect(occ[0].end.getTime() - occ[0].start.getTime()).toBe(2 * 60 * 60 * 1000);
  });
});

describe("meetingsToCalendarEvents", () => {
  it("keys occurrences as meetingId@startIso", () => {
    const events = meetingsToCalendarEvents([makeMeeting({})], RANGE_START, RANGE_END);
    expect(events).toHaveLength(1);
    expect(events[0].key).toBe("10000000-0000-4000-8000-000000000001@2026-12-20T18:00:00.000Z");
    expect(events[0].meetingId).toBe(events[0].meeting.id);
  });
});

describe("findConflictingOccurrenceKeys", () => {
  it("flags overlapping meetings that share a participant", () => {
    const a = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000aa",
      participants: [{ meetingId: "x", userId: 2, username: "u2", status: "invited" }],
    });
    const b = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000bb",
      startTs: new Date("2026-12-20T19:00:00Z"), // overlaps a (18-20)
      endTs: new Date("2026-12-20T21:00:00Z"),
      participants: [{ meetingId: "x", userId: 2, username: "u2", status: "invited" }],
    });
    const conflicts = findConflictingOccurrenceKeys([a, b], RANGE_START, RANGE_END);
    expect(conflicts.size).toBe(2);
  });

  it("ignores overlaps when no participant is shared", () => {
    const a = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000aa",
      participants: [{ meetingId: "x", userId: 2, username: "u2", status: "invited" }],
    });
    const b = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000bb",
      startTs: new Date("2026-12-20T19:00:00Z"),
      endTs: new Date("2026-12-20T21:00:00Z"),
      participants: [{ meetingId: "x", userId: 3, username: "u3", status: "invited" }],
    });
    expect(findConflictingOccurrenceKeys([a, b], RANGE_START, RANGE_END).size).toBe(0);
  });

  it("ignores non-overlapping meetings sharing a participant", () => {
    const a = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000aa",
      participants: [{ meetingId: "x", userId: 2, username: "u2", status: "invited" }],
    });
    const b = makeMeeting({
      id: "10000000-0000-4000-8000-0000000000bb",
      startTs: new Date("2026-12-20T20:00:00Z"), // starts exactly when a ends
      endTs: new Date("2026-12-20T22:00:00Z"),
      participants: [{ meetingId: "x", userId: 2, username: "u2", status: "invited" }],
    });
    expect(findConflictingOccurrenceKeys([a, b], RANGE_START, RANGE_END).size).toBe(0);
  });
});

describe("ics export", () => {
  it("toIcsDate produces UTC [y, m, d, h, min]", () => {
    expect(toIcsDate(new Date("2026-12-20T18:30:00Z"))).toEqual([2026, 12, 20, 18, 30]);
  });

  it("maps meetings to ics events, keeping the RRULE for recurring ones", () => {
    const events = meetingsToIcsEvents([
      makeMeeting({ location: "Stage", description: "Act 1", rrule: "FREQ=WEEKLY;COUNT=4" }),
      makeMeeting({ id: "10000000-0000-4000-8000-0000000000cc", title: "One-off" }),
    ]);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      title: "Rehearsal",
      start: [2026, 12, 20, 18, 0],
      end: [2026, 12, 20, 20, 0],
      location: "Stage",
      description: "Act 1",
      recurrenceRule: "FREQ=WEEKLY;COUNT=4",
    });
    expect(events[1].recurrenceRule).toBeUndefined();
    expect(events[1].location).toBeUndefined();
  });
});

describe("datetime-local conversion", () => {
  it("round-trips through local time", () => {
    const d = new Date(2026, 11, 20, 18, 30); // local time
    const s = toLocalInputValue(d);
    expect(s).toBe("2026-12-20T18:30");
    expect(fromLocalInputValue(s).getTime()).toBe(d.getTime());
  });
});

describe("countParticipantResponses", () => {
  it("tallies accepted / declined / pending (invited+optional count as pending)", () => {
    const counts = countParticipantResponses([
      { status: "accepted" },
      { status: "declined" },
      { status: "invited" },
      { status: "optional" },
      { status: "accepted" },
    ]);
    expect(counts).toEqual({ accepted: 2, declined: 1, pending: 2 });
  });

  it("returns zeros for no participants", () => {
    expect(countParticipantResponses([])).toEqual({ accepted: 0, declined: 0, pending: 0 });
  });
});

describe("splitEventsByNow", () => {
  const NOW = new Date("2026-12-15T12:00:00Z");

  it("splits around now: ongoing counts as upcoming, past sorted most-recent-first", () => {
    const events = meetingsToCalendarEvents(
      [
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000a1",
          title: "Past",
          startTs: new Date("2026-12-01T10:00:00Z"),
          endTs: new Date("2026-12-01T11:00:00Z"),
        }),
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000a2",
          title: "Ongoing",
          startTs: new Date("2026-12-15T11:00:00Z"),
          endTs: new Date("2026-12-15T13:00:00Z"),
        }),
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000a3",
          title: "Future",
          startTs: new Date("2026-12-20T18:00:00Z"),
          endTs: new Date("2026-12-20T20:00:00Z"),
        }),
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000a4",
          title: "Older past",
          startTs: new Date("2026-11-01T10:00:00Z"),
          endTs: new Date("2026-11-01T11:00:00Z"),
        }),
      ],
      new Date("2026-01-01T00:00:00Z"),
      new Date("2027-06-01T00:00:00Z"),
    );
    const { upcoming, past } = splitEventsByNow(events, NOW);
    expect(upcoming.map((e) => e.title)).toEqual(["Ongoing", "Future"]);
    expect(past.map((e) => e.title)).toEqual(["Past", "Older past"]);
  });

  it("sorts upcoming soonest-first across meetings", () => {
    const events = meetingsToCalendarEvents(
      [
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000b1",
          title: "Later",
          startTs: new Date("2026-12-25T18:00:00Z"),
          endTs: new Date("2026-12-25T20:00:00Z"),
        }),
        makeMeeting({
          id: "10000000-0000-4000-8000-0000000000b2",
          title: "Sooner",
          startTs: new Date("2026-12-16T18:00:00Z"),
          endTs: new Date("2026-12-16T20:00:00Z"),
        }),
      ],
      new Date("2026-12-01T00:00:00Z"),
      new Date("2027-01-31T00:00:00Z"),
    );
    const { upcoming, past } = splitEventsByNow(events, NOW);
    expect(upcoming.map((e) => e.title)).toEqual(["Sooner", "Later"]);
    expect(past).toEqual([]);
  });
});
