import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { PlanningRepository } from "./planning.repository.ts";
import { MeetingNotFound } from "./planning.repository.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { ListMeetingsUseCase } from "./list-meetings.use-case.ts";
import { ListParticipantsUseCase } from "./list-participants.use-case.ts";
import { GetMeetingUseCase } from "./get-meeting.use-case.ts";
import { CreateMeetingUseCase } from "./create-meeting.use-case.ts";
import { UpdateMeetingUseCase } from "./update-meeting.use-case.ts";
import { DeleteMeetingUseCase } from "./delete-meeting.use-case.ts";

const ctx = { get: () => ({ userId: 1 }) } as unknown as UserContextService;

function mockUserPlays(permissions: Record<string, boolean>) {
  return {
    checkPlayPermission: vi.fn(async ({ permission }: { permission: string }) =>
      permissions[permission] ? Result.ok(undefined) : Result.failure(new PlayAccessForbidden()),
    ),
  } as unknown as UserPlaysRepository;
}

const MEETING_ID = "10000000-0000-4000-8000-000000000001";

const sampleMeeting = {
  id: MEETING_ID,
  playId: 1,
  title: "Rehearsal",
  type: "rehearsal" as const,
  startTs: new Date("2026-12-20T18:00:00Z"),
  endTs: new Date("2026-12-20T20:00:00Z"),
  location: "Theatre",
  description: "",
  rrule: null,
  scriptLineId: null,
  createdBy: 1,
  lastModifiedDate: new Date(0),
  createdDate: new Date(0),
  participants: [
    { meetingId: MEETING_ID, userId: 2, username: "actor", status: "invited" as const },
  ],
};

const start = new Date("2026-12-20T18:00:00Z");
const end = new Date("2026-12-20T20:00:00Z");

describe("ListMeetingsUseCase (unit)", () => {
  it("happy path: returns meetings and canWrite flag", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      listMeetings: vi.fn().mockResolvedValue([sampleMeeting]),
    } as unknown as PlanningRepository;
    const useCase = new ListMeetingsUseCase(
      planningRepository,
      mockUserPlays({ planningRead: true, planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u" });
    expect(res.isOk()).toBe(true);
    const { meetings, canWrite } = res.dataOrThrow();
    expect(meetings).toHaveLength(1);
    expect(canWrite).toBe(true);
  });

  it("error: no planningRead -> FORBIDDEN", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn(),
      listMeetings: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new ListMeetingsUseCase(
      planningRepository,
      mockUserPlays({ planningRead: false }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
    expect(planningRepository.listMeetings).not.toHaveBeenCalled();
  });
});

describe("ListParticipantsUseCase (unit)", () => {
  it("happy path: returns participants", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      listParticipants: vi
        .fn()
        .mockResolvedValue([{ userId: 1, username: "owner", fullName: "Owner", role: "owner" }]),
    } as unknown as PlanningRepository;
    const useCase = new ListParticipantsUseCase(
      planningRepository,
      mockUserPlays({ planningRead: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u" });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().participants[0].username).toBe("owner");
  });

  it("error: no planningRead -> FORBIDDEN", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn(),
      listParticipants: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new ListParticipantsUseCase(
      planningRepository,
      mockUserPlays({ planningRead: false }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
  });
});

describe("GetMeetingUseCase (unit)", () => {
  it("happy path", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      getMeeting: vi.fn().mockResolvedValue(Result.ok(sampleMeeting)),
    } as unknown as PlanningRepository;
    const useCase = new GetMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningRead: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().meeting.id).toBe(MEETING_ID);
  });

  it("error: unknown meeting -> NOT_FOUND", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      getMeeting: vi.fn().mockResolvedValue(Result.failure(new MeetingNotFound(MEETING_ID))),
    } as unknown as PlanningRepository;
    const useCase = new GetMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningRead: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });
});

describe("CreateMeetingUseCase (unit)", () => {
  it("happy path: creates with participants and defaults", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      createMeeting: vi.fn().mockResolvedValue(sampleMeeting),
    } as unknown as PlanningRepository;
    const useCase = new CreateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({
      uri: "u",
      title: "Rehearsal",
      type: "rehearsal",
      startTs: start,
      endTs: end,
      participants: [{ userId: 2 }],
    });
    expect(res.isOk()).toBe(true);
    expect(planningRepository.createMeeting).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: "Rehearsal", type: "rehearsal", rrule: null }),
      [{ userId: 2, status: "invited" }],
    );
  });

  it("error: end before start -> BAD_REQUEST", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      createMeeting: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new CreateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", title: "X", startTs: end, endTs: start });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("BAD_REQUEST");
    expect(planningRepository.createMeeting).not.toHaveBeenCalled();
  });

  it("error: no planningWrite -> FORBIDDEN", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn(),
      createMeeting: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new CreateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: false }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", title: "X", startTs: start, endTs: end });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
  });

  it("error: unknown play -> NOT_FOUND", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("nope"))),
      createMeeting: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new CreateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "nope", title: "X", startTs: start, endTs: end });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });
});

describe("UpdateMeetingUseCase (unit)", () => {
  it("happy path: merges partial fields with current values", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      getMeeting: vi.fn().mockResolvedValue(Result.ok(sampleMeeting)),
      updateMeeting: vi.fn().mockResolvedValue(Result.ok({ ...sampleMeeting, title: "New" })),
    } as unknown as PlanningRepository;
    const useCase = new UpdateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID, title: "New" });
    expect(res.isOk()).toBe(true);
    expect(planningRepository.updateMeeting).toHaveBeenCalledWith(
      1,
      MEETING_ID,
      expect.objectContaining({ title: "New", startTs: start, endTs: end }),
      null,
    );
  });

  it("error: unknown meeting -> NOT_FOUND", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      getMeeting: vi.fn().mockResolvedValue(Result.failure(new MeetingNotFound(MEETING_ID))),
      updateMeeting: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new UpdateMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID, title: "New" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
    expect(planningRepository.updateMeeting).not.toHaveBeenCalled();
  });
});

describe("DeleteMeetingUseCase (unit)", () => {
  it("happy path", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      deleteMeeting: vi.fn().mockResolvedValue(Result.ok(MEETING_ID)),
    } as unknown as PlanningRepository;
    const useCase = new DeleteMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().deletedId).toBe(MEETING_ID);
  });

  it("error: no planningWrite -> FORBIDDEN", async () => {
    const planningRepository = {
      getPlayIdByUri: vi.fn(),
      deleteMeeting: vi.fn(),
    } as unknown as PlanningRepository;
    const useCase = new DeleteMeetingUseCase(
      planningRepository,
      mockUserPlays({ planningWrite: false }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", id: MEETING_ID });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
    expect(planningRepository.deleteMeeting).not.toHaveBeenCalled();
  });
});
