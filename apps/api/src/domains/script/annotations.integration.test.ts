import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Sql } from "postgres";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import { AnnotationsRepository } from "./annotations.repository.ts";
import {
  AnnotationNotFound,
  AnnotationRangeInvalid,
  CreateAnnotationUseCase,
  DeleteAnnotationUseCase,
  ListAnnotationsUseCase,
} from "./annotations.use-cases.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";

/**
 * Integration tests (real Postgres) for inline script annotations (#310):
 * annotationsRead/annotationsWrite are enforced server-side in the use cases —
 * a viewer can list but not create (FORBIDDEN), a non-participant gets
 * NOT_FOUND, and the owner can create whole-line and word-range annotations.
 */
describe("script annotations permission enforcement (real Postgres)", () => {
  let sql: Sql;
  let ownerId: number;
  let viewerId: number;
  let outsiderId: number;
  const playUri = "10000000-0000-4000-8000-00000000aa10";
  let scriptId: number;
  let lineId: string;

  function ctxFor(userId: number): UserContextService {
    return { get: () => ({ userId }) } as unknown as UserContextService;
  }

  function makeRepos(userId: number) {
    const ctx = ctxFor(userId);
    return {
      annotationsRepository: new AnnotationsRepository(sql, ctx),
      userPlaysRepository: new UserPlaysRepository(sql, ctx),
      ctx,
    };
  }

  beforeAll(async () => {
    sql = await setupTestDatabase();
    const [owner] = await sql<{ id: number }[]>`
      INSERT INTO users (clerk_id, username, full_name, primary_email)
      VALUES ('it_ann_owner', 'annowner', 'Ann Owner', 'annowner@example.com')
      RETURNING id
    `;
    ownerId = owner.id;
    const [viewer] = await sql<{ id: number }[]>`
      INSERT INTO users (clerk_id, username, full_name, primary_email)
      VALUES ('it_ann_viewer', 'annviewer', 'Ann Viewer', 'annviewer@example.com')
      RETURNING id
    `;
    viewerId = viewer.id;
    const [outsider] = await sql<{ id: number }[]>`
      INSERT INTO users (clerk_id, username, full_name, primary_email)
      VALUES ('it_ann_outsider', 'annoutsider', 'Ann Outsider', 'annoutsider@example.com')
      RETURNING id
    `;
    outsiderId = outsider.id;

    lineId = "123e4567-e89b-42d3-a456-426614174000";
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('annchecksum', '{}'::jsonb, ARRAY[${lineId}::uuid])
      RETURNING id
    `;
    scriptId = script.id;
    await sql`
      INSERT INTO lines (id, script_id, type) VALUES (${lineId}::uuid, ${scriptId}, 'chartext')
    `;
    await sql`
      INSERT INTO lines_contents (id, script_id, type, line_id, line_type, text, checksum, version, author_id)
      VALUES (gen_random_uuid(), ${scriptId}, 'saved_version', ${lineId}::uuid, 'chartext',
              'Hello brave new world', 'cccccccccccccccccccccccccccccccc', 1, ${ownerId})
    `;

    const { userPlaysRepository: ownerRepo } = makeRepos(ownerId);
    await ownerRepo.createPlay({ title: "Annotations play", uri: playUri, scriptId });
    const [playRow] = await sql<{ id: number }[]>`SELECT id FROM plays WHERE uri = ${playUri}`;
    const [viewerRole] = await sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = 'viewer'
    `;
    await sql`
      INSERT INTO users_in_plays (user_id, play_id, role_id)
      VALUES (${viewerId}, ${playRow.id}, ${viewerRole.id})
    `;
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it("owner can create whole-line and word-range annotations and list them", async () => {
    const { annotationsRepository, userPlaysRepository } = makeRepos(ownerId);
    const create = new CreateAnnotationUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(ownerId),
    );

    const whole = await create.execute({
      uri: playUri,
      from: "play",
      lineId,
      text: "Whole line note",
    });
    expect(whole.isOk()).toBe(true);
    expect(whole.dataOrThrow().authorId).toBe(ownerId);
    expect(whole.dataOrThrow().authorName).toBe("annowner");
    expect(whole.dataOrThrow().startChar).toBeNull();
    expect(whole.dataOrThrow().createdDate).toBeInstanceOf(Date);

    // "brave" = offsets 6..11 in "Hello brave new world"
    const ranged = await create.execute({
      uri: playUri,
      from: "play",
      lineId,
      text: "emphasize this",
      startChar: 6,
      endChar: 11,
    });
    expect(ranged.isOk()).toBe(true);
    expect(ranged.dataOrThrow().startChar).toBe(6);
    expect(ranged.dataOrThrow().endChar).toBe(11);

    const list = new ListAnnotationsUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(ownerId),
    );
    const res = await list.execute({ uri: playUri, from: "play" });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().annotations).toHaveLength(2);
  });

  it("rejects a range beyond the saved line text", async () => {
    const { annotationsRepository, userPlaysRepository } = makeRepos(ownerId);
    const create = new CreateAnnotationUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(ownerId),
    );
    const res = await create.execute({
      uri: playUri,
      from: "play",
      lineId,
      text: "x",
      startChar: 0,
      endChar: 999,
    });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow()).toBeInstanceOf(AnnotationRangeInvalid);
  });

  it("viewer (annotationsRead) can list but gets FORBIDDEN on create", async () => {
    const { annotationsRepository, userPlaysRepository } = makeRepos(viewerId);
    const list = new ListAnnotationsUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(viewerId),
    );
    const listRes = await list.execute({ uri: playUri, from: "play" });
    expect(listRes.isOk()).toBe(true);

    const create = new CreateAnnotationUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(viewerId),
    );
    const createRes = await create.execute({ uri: playUri, from: "play", lineId, text: "nope" });
    expect(createRes.isFailure()).toBe(true);
    expect(createRes.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
  });

  it("non-participant gets NOT_FOUND on both list and create", async () => {
    const { annotationsRepository, userPlaysRepository } = makeRepos(outsiderId);
    const list = new ListAnnotationsUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(outsiderId),
    );
    const listRes = await list.execute({ uri: playUri, from: "play" });
    expect(listRes.isFailure()).toBe(true);
    expect(listRes.errorOrThrow()).toBeInstanceOf(PlayNotFound);

    const create = new CreateAnnotationUseCase(
      annotationsRepository,
      userPlaysRepository,
      ctxFor(outsiderId),
    );
    const createRes = await create.execute({ uri: playUri, from: "play", lineId, text: "nope" });
    expect(createRes.isFailure()).toBe(true);
    expect(createRes.errorOrThrow()).toBeInstanceOf(PlayNotFound);
  });

  it("owner can delete an annotation (annotationsDelete); viewer FORBIDDEN; outsider NOT_FOUND", async () => {
    const ownerRepos = makeRepos(ownerId);
    const create = new CreateAnnotationUseCase(
      ownerRepos.annotationsRepository,
      ownerRepos.userPlaysRepository,
      ctxFor(ownerId),
    );
    const created = await create.execute({ uri: playUri, from: "play", lineId, text: "to delete" });
    expect(created.isOk()).toBe(true);
    const annotationId = created.dataOrThrow().id;

    const del = new DeleteAnnotationUseCase(
      ownerRepos.annotationsRepository,
      ownerRepos.userPlaysRepository,
      ctxFor(ownerId),
    );
    const res = await del.execute({ uri: playUri, from: "play", annotationId });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().deleted).toBe(true);

    // deleting again -> NOT_FOUND (scoped to this play's script)
    const again = await del.execute({ uri: playUri, from: "play", annotationId });
    expect(again.isFailure()).toBe(true);
    expect(again.errorOrThrow()).toBeInstanceOf(AnnotationNotFound);

    // viewer has annotationsRead but not annotationsDelete -> FORBIDDEN
    const viewerRepos = makeRepos(viewerId);
    const viewerDel = new DeleteAnnotationUseCase(
      viewerRepos.annotationsRepository,
      viewerRepos.userPlaysRepository,
      ctxFor(viewerId),
    );
    const forbidden = await viewerDel.execute({
      uri: playUri,
      from: "play",
      annotationId: "423e4567-e89b-42d3-a456-426614174000",
    });
    expect(forbidden.isFailure()).toBe(true);
    expect(forbidden.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);

    // non-participant -> NOT_FOUND
    const outsiderRepos = makeRepos(outsiderId);
    const outsiderDel = new DeleteAnnotationUseCase(
      outsiderRepos.annotationsRepository,
      outsiderRepos.userPlaysRepository,
      ctxFor(outsiderId),
    );
    const notFound = await outsiderDel.execute({
      uri: playUri,
      from: "play",
      annotationId: "423e4567-e89b-42d3-a456-426614174000",
    });
    expect(notFound.isFailure()).toBe(true);
    expect(notFound.errorOrThrow()).toBeInstanceOf(PlayNotFound);
  });
});
