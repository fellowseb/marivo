import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Sql } from "postgres";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import { PlanningRepository } from "./planning.repository.ts";
import { ListMeetingsUseCase } from "./list-meetings.use-case.ts";
import { ListParticipantsUseCase } from "./list-participants.use-case.ts";
import { GetMeetingUseCase } from "./get-meeting.use-case.ts";
import { CreateMeetingUseCase } from "./create-meeting.use-case.ts";
import { UpdateMeetingUseCase } from "./update-meeting.use-case.ts";
import { DeleteMeetingUseCase } from "./delete-meeting.use-case.ts";

/**
 * Integration tests (real Postgres) for the planning meetings API (#322):
 * CRUD + participant replace + cascade delete, and server-side RBAC
 * enforcement (viewer read-only, non-participant NOT_FOUND).
 */
describe("planning meetings (real Postgres)", () => {
  let sql: Sql;
  let ownerId: number;
  let editorId: number;
  let viewerId: number;
  let outsiderId: number;
  let playUri: string;
  let playId: number;

  function ctxFor(userId: number): UserContextService {
    return { get: () => ({ userId }) } as unknown as UserContextService;
  }

  function makeUseCases(userId: number) {
    const ctx = ctxFor(userId);
    const planningRepository = new PlanningRepository(sql, ctx);
    const userPlaysRepository = new UserPlaysRepository(sql, ctx);
    return {
      planningRepository,
      list: new ListMeetingsUseCase(planningRepository, userPlaysRepository, ctx),
      listParticipants: new ListParticipantsUseCase(planningRepository, userPlaysRepository, ctx),
      get: new GetMeetingUseCase(planningRepository, userPlaysRepository, ctx),
      create: new CreateMeetingUseCase(planningRepository, userPlaysRepository, ctx),
      update: new UpdateMeetingUseCase(planningRepository, userPlaysRepository, ctx),
      remove: new DeleteMeetingUseCase(planningRepository, userPlaysRepository, ctx),
    };
  }

  const start = new Date("2026-12-20T18:00:00Z");
  const end = new Date("2026-12-20T20:00:00Z");

  beforeAll(async () => {
    sql = await setupTestDatabase();
    const mkUser = async (clerkId: string, username: string) => {
      const [u] = await sql<{ id: number }[]>`
        INSERT INTO users (clerk_id, username, full_name, primary_email)
        VALUES (${clerkId}, ${username}, ${username}, ${username + "@example.com"})
        RETURNING id
      `;
      return u.id;
    };
    ownerId = await mkUser("it_plan_owner", "planowner");
    editorId = await mkUser("it_plan_editor", "planeditor");
    viewerId = await mkUser("it_plan_viewer", "planviewer");
    outsiderId = await mkUser("it_plan_outsider", "planoutsider");

    playUri = "30000000-0000-4000-8000-000000000pl1";
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('planchecksum', '{}'::jsonb, ARRAY[gen_random_uuid()])
      RETURNING id
    `;
    const ownerRepo = new UserPlaysRepository(sql, ctxFor(ownerId));
    playId = await ownerRepo.createPlay({
      title: "Planning play",
      uri: playUri,
      scriptId: script.id,
    });
    for (const [userId, role] of [
      [editorId, "editor"],
      [viewerId, "viewer"],
    ] as const) {
      const [roleRow] = await sql<{ id: number }[]>`
        SELECT id FROM roles WHERE play_id = ${playId} AND name = ${role}
      `;
      await sql`
        INSERT INTO users_in_plays (user_id, play_id, role_id)
        VALUES (${userId}, ${playId}, ${roleRow.id})
      `;
    }
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it("owner creates a meeting with participants; list/get return it", async () => {
    const owner = makeUseCases(ownerId);
    const created = await owner.create.execute({
      uri: playUri,
      title: "First rehearsal",
      type: "rehearsal",
      startTs: start,
      endTs: end,
      location: "Main stage",
      rrule: "FREQ=WEEKLY;COUNT=4",
      participants: [
        { userId: editorId, status: "invited" },
        { userId: viewerId, status: "optional" },
      ],
    });
    expect(created.isOk()).toBe(true);
    const meeting = created.dataOrThrow().meeting;
    expect(meeting.title).toBe("First rehearsal");
    expect(meeting.type).toBe("rehearsal");
    expect(meeting.rrule).toBe("FREQ=WEEKLY;COUNT=4");
    expect(meeting.startTs.toISOString()).toBe(start.toISOString());
    expect(meeting.participants).toHaveLength(2);
    expect(meeting.participants.map((p) => p.username).sort()).toEqual([
      "planeditor",
      "planviewer",
    ]);

    const list = await owner.list.execute({ uri: playUri });
    expect(list.isOk()).toBe(true);
    expect(list.dataOrThrow().meetings).toHaveLength(1);
    expect(list.dataOrThrow().canWrite).toBe(true);

    const got = await owner.get.execute({ uri: playUri, id: meeting.id });
    expect(got.isOk()).toBe(true);
    expect(got.dataOrThrow().meeting.id).toBe(meeting.id);
  });

  it("rejects end <= start with BAD_REQUEST", async () => {
    const owner = makeUseCases(ownerId);
    const res = await owner.create.execute({
      uri: playUri,
      title: "Broken",
      startTs: end,
      endTs: start,
    });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("BAD_REQUEST");
  });

  it("editor (planningWrite) can create/update/delete; viewer (planningRead only) cannot write", async () => {
    const editor = makeUseCases(editorId);
    const viewer = makeUseCases(viewerId);

    const created = await editor.create.execute({
      uri: playUri,
      title: "Read-through",
      type: "read-through",
      startTs: start,
      endTs: end,
    });
    expect(created.isOk()).toBe(true);
    const id = created.dataOrThrow().meeting.id;

    const updated = await editor.update.execute({
      uri: playUri,
      id,
      title: "Read-through (moved)",
      participants: [{ userId: viewerId, status: "invited" }],
    });
    expect(updated.isOk()).toBe(true);
    expect(updated.dataOrThrow().meeting.title).toBe("Read-through (moved)");
    expect(updated.dataOrThrow().meeting.participants).toHaveLength(1);

    // viewer can read but not write
    const viewerList = await viewer.list.execute({ uri: playUri });
    expect(viewerList.isOk()).toBe(true);
    expect(viewerList.dataOrThrow().canWrite).toBe(false);
    expect(viewerList.dataOrThrow().meetings.length).toBeGreaterThanOrEqual(2);
    const forbidden = await viewer.create.execute({
      uri: playUri,
      title: "Nope",
      startTs: start,
      endTs: end,
    });
    expect(forbidden.isFailure()).toBe(true);
    expect(forbidden.errorOrThrow().code).toBe("FORBIDDEN");
    const forbiddenDelete = await viewer.remove.execute({ uri: playUri, id });
    expect(forbiddenDelete.isFailure()).toBe(true);
    expect(forbiddenDelete.errorOrThrow().code).toBe("FORBIDDEN");

    const removed = await editor.remove.execute({ uri: playUri, id });
    expect(removed.isOk()).toBe(true);
    const gone = await editor.get.execute({ uri: playUri, id });
    expect(gone.isFailure()).toBe(true);
    expect(gone.errorOrThrow().code).toBe("NOT_FOUND");
  });

  it("listParticipants returns owner + participants with roles", async () => {
    const owner = makeUseCases(ownerId);
    const res = await owner.listParticipants.execute({ uri: playUri });
    expect(res.isOk()).toBe(true);
    const participants = res.dataOrThrow().participants;
    const byUsername = new Map(participants.map((p) => [p.username, p]));
    expect(byUsername.get("planowner")?.role).toBe("owner");
    expect(byUsername.get("planeditor")?.role).toBe("editor");
    expect(byUsername.get("planviewer")?.role).toBe("viewer");
    expect(byUsername.has("planoutsider")).toBe(false);
    // usable as meeting participant ids
    expect(byUsername.get("planeditor")?.userId).toBe(editorId);
  });

  it("non-participant gets NOT_FOUND (not FORBIDDEN) on list and create", async () => {
    const outsider = makeUseCases(outsiderId);
    const list = await outsider.list.execute({ uri: playUri });
    expect(list.isFailure()).toBe(true);
    expect(list.errorOrThrow().code).toBe("NOT_FOUND");
    const created = await outsider.create.execute({
      uri: playUri,
      title: "Nope",
      startTs: start,
      endTs: end,
    });
    expect(created.isFailure()).toBe(true);
    expect(created.errorOrThrow().code).toBe("NOT_FOUND");
  });

  it("deleting a meeting cascades its participants", async () => {
    const owner = makeUseCases(ownerId);
    const created = await owner.create.execute({
      uri: playUri,
      title: "Tech rehearsal",
      type: "tech",
      startTs: start,
      endTs: end,
      participants: [{ userId: editorId }],
    });
    expect(created.isOk()).toBe(true);
    const id = created.dataOrThrow().meeting.id;
    const [before] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM meeting_participants WHERE meeting_id = ${id}
    `;
    expect(Number(before.count)).toBe(1);

    const removed = await owner.remove.execute({ uri: playUri, id });
    expect(removed.isOk()).toBe(true);
    const [after] = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM meeting_participants WHERE meeting_id = ${id}
    `;
    expect(Number(after.count)).toBe(0);
  });

  it("meetings of another play are not visible", async () => {
    // second play owned by the same user
    const otherUri = "30000000-0000-4000-8000-000000000pl2";
    const [script2] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('planchecksum2', '{}'::jsonb, ARRAY[gen_random_uuid()])
      RETURNING id
    `;
    const ownerRepo = new UserPlaysRepository(sql, ctxFor(ownerId));
    const otherPlayId = await ownerRepo.createPlay({
      title: "Other play",
      uri: otherUri,
      scriptId: script2.id,
    });
    const owner = makeUseCases(ownerId);
    const created = await owner.create.execute({
      uri: otherUri,
      title: "Other play meeting",
      startTs: start,
      endTs: end,
    });
    expect(created.isOk()).toBe(true);
    const id = created.dataOrThrow().meeting.id;

    // not visible under the first play
    const got = await owner.get.execute({ uri: playUri, id });
    expect(got.isFailure()).toBe(true);
    expect(got.errorOrThrow().code).toBe("NOT_FOUND");
    const list = await owner.list.execute({ uri: playUri });
    expect(list.dataOrThrow().meetings.every((m) => m.playId === playId)).toBe(true);
    expect(otherPlayId).not.toBe(playId);
  });
});
