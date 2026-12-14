import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Sql } from "postgres";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { ListNotesPagesUseCase } from "./list-notes-pages.use-case.ts";
import { GetNotesPageUseCase } from "./get-notes-page.use-case.ts";
import { SaveNotesPageContentUseCase } from "./save-notes-page-content.use-case.ts";
import { CreateNotesPageUseCase } from "./create-notes-page.use-case.ts";
import { UpdateNotesPageUseCase } from "./update-notes-page.use-case.ts";
import { DeleteNotesPageUseCase } from "./delete-notes-page.use-case.ts";
import { seedBuiltinNotesPages } from "./seed-builtin-notes.ts";

/**
 * Integration tests (real Postgres) for the staging notes knowledge base
 * (#320): CRUD + cascade delete + slug reuse, and server-side RBAC
 * enforcement (reader vs writer vs admin vs non-participant).
 */
describe("staging notes pages (real Postgres)", () => {
  let sql: Sql;
  let ownerId: number;
  let editorId: number;
  let viewerId: number;
  let outsiderId: number;
  let playUri: string;

  function ctxFor(userId: number): UserContextService {
    return { get: () => ({ userId }) } as unknown as UserContextService;
  }

  function makeUseCases(userId: number) {
    const ctx = ctxFor(userId);
    const notesRepository = new StagingNotesRepository(sql, ctx);
    const userPlaysRepository = new UserPlaysRepository(sql, ctx);
    return {
      notesRepository,
      list: new ListNotesPagesUseCase(notesRepository, userPlaysRepository, ctx),
      get: new GetNotesPageUseCase(notesRepository, userPlaysRepository, ctx),
      saveContent: new SaveNotesPageContentUseCase(notesRepository, userPlaysRepository, ctx),
      create: new CreateNotesPageUseCase(notesRepository, userPlaysRepository, ctx),
      update: new UpdateNotesPageUseCase(notesRepository, userPlaysRepository, ctx),
      remove: new DeleteNotesPageUseCase(notesRepository, userPlaysRepository, ctx),
    };
  }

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
    ownerId = await mkUser("it_notes_owner", "notesowner");
    editorId = await mkUser("it_notes_editor", "noteseditor");
    viewerId = await mkUser("it_notes_viewer", "notesviewer");
    outsiderId = await mkUser("it_notes_outsider", "notesoutsider");

    playUri = "30000000-0000-4000-8000-000000000nt1";
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('noteschecksum', '{}'::jsonb, ARRAY[gen_random_uuid()])
      RETURNING id
    `;
    const ownerRepo = new UserPlaysRepository(sql, ctxFor(ownerId));
    const playId = await ownerRepo.createPlay({
      title: "Notes play",
      uri: playUri,
      scriptId: script.id,
    });
    const [playRow] = await sql<{ id: number }[]>`SELECT id FROM plays WHERE uri = ${playUri}`;
    for (const [userId, role] of [
      [editorId, "editor"],
      [viewerId, "viewer"],
    ] as const) {
      const [roleRow] = await sql<{ id: number }[]>`
        SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = ${role}
      `;
      await sql`
        INSERT INTO users_in_plays (user_id, play_id, role_id)
        VALUES (${userId}, ${playRow.id}, ${roleRow.id})
      `;
    }
    // seed the builtin menu (as the create-play flows do)
    await seedBuiltinNotesPages(makeUseCases(ownerId).notesRepository, playId, [
      { id: "char-1", name: "DORANTE" },
    ]);
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it("seeds the builtin menu: Home, Dramaturgy, Characters + per-character subpage, Lights, Sound effects, Archived", async () => {
    const owner = makeUseCases(ownerId);
    const list = await owner.list.execute({ uri: playUri });
    expect(list.isOk()).toBe(true);
    const { pages, canAdmin } = list.dataOrThrow();
    expect(canAdmin).toBe(true); // owner is admin
    const bySlug = new Map(pages.map((p) => [p.slug, p]));
    for (const slug of [
      "home",
      "dramaturgy",
      "characters",
      "lights",
      "sound-effects",
      "archived",
    ]) {
      expect(bySlug.has(slug)).toBe(true);
    }
    // per-character subpage linked to the character entity
    const dorante = pages.find((p) => p.title === "DORANTE");
    expect(dorante).toBeTruthy();
    expect(dorante?.parentId).toBe(bySlug.get("characters")?.id);
    expect(dorante?.relatedEntityType).toBe("character");
    expect(dorante?.relatedEntityId).toBe("char-1");
    // Archived is seeded archived
    expect(bySlug.get("archived")?.archived).toBe(true);
    // character subpage content starts with the title (level-1 header) +
    // description, then has the Personality / Costumes sections
    const page = await owner.get.execute({ uri: playUri, slug: "dorante" });
    expect(page.isOk()).toBe(true);
    const blocks = page.dataOrThrow().page.content.blocks as {
      type: string;
      data: { text: string; level?: number };
    }[];
    expect(blocks[0]).toMatchObject({ type: "header", data: { text: "DORANTE", level: 1 } });
    expect(blocks[1]?.type).toBe("paragraph");
    const sectionHeadings = blocks
      .filter((b) => b.type === "header" && b.data.level === 2)
      .map((b) => b.data.text);
    expect(sectionHeadings).toEqual(["Personality", "Costumes"]);
  });

  it("admin can create a page (slug derived from title), writer and reader cannot", async () => {
    const owner = makeUseCases(ownerId);
    const created = await owner.create.execute({ uri: playUri, title: "My new page!" });
    expect(created.isOk()).toBe(true);
    expect(created.dataOrThrow().page.slug).toBe("my-new-page");
    // content must be stored as a real jsonb object, not a JSON string
    const [typeRow] = await sql<{ t: string }[]>`
      SELECT jsonb_typeof(content) AS t FROM staging_notes_pages
      WHERE id = ${created.dataOrThrow().page.id}
    `;
    expect(typeRow.t).toBe("object");

    const editor = makeUseCases(editorId);
    const viewer = makeUseCases(viewerId);
    const editorCreate = await editor.create.execute({ uri: playUri, title: "Nope" });
    expect(editorCreate.isFailure()).toBe(true);
    expect(editorCreate.errorOrThrow().code).toBe("FORBIDDEN");
    const viewerCreate = await viewer.create.execute({ uri: playUri, title: "Nope" });
    expect(viewerCreate.isFailure()).toBe(true);
    expect(viewerCreate.errorOrThrow().code).toBe("FORBIDDEN");
  });

  it("writer can save content of an existing page but cannot create/update/delete; reader cannot save", async () => {
    const owner = makeUseCases(ownerId);
    const editor = makeUseCases(editorId);
    const viewer = makeUseCases(viewerId);
    const home = await owner.get.execute({ uri: playUri, slug: "home" });
    const pageId = home.dataOrThrow().page.id;

    const doc = {
      time: 1,
      version: "2.28.2",
      blocks: [{ id: "b1", type: "paragraph", data: { text: "hello" } }],
    };
    const saved = await editor.saveContent.execute({ uri: playUri, pageId, content: doc });
    expect(saved.isOk()).toBe(true);

    const got = await editor.get.execute({ uri: playUri, slug: "home" });
    expect(got.dataOrThrow().page.content.blocks).toHaveLength(1);
    expect(got.dataOrThrow().canWrite).toBe(true);
    expect(got.dataOrThrow().canAdmin).toBe(false);

    // writer cannot administer
    const upd = await editor.update.execute({ uri: playUri, pageId, title: "Renamed" });
    expect(upd.isFailure()).toBe(true);
    expect(upd.errorOrThrow().code).toBe("FORBIDDEN");
    const del = await editor.remove.execute({ uri: playUri, pageId });
    expect(del.isFailure()).toBe(true);
    expect(del.errorOrThrow().code).toBe("FORBIDDEN");

    // reader cannot save content
    const viewerSave = await viewer.saveContent.execute({ uri: playUri, pageId, content: doc });
    expect(viewerSave.isFailure()).toBe(true);
    expect(viewerSave.errorOrThrow().code).toBe("FORBIDDEN");
    const viewerGet = await viewer.get.execute({ uri: playUri, slug: "home" });
    expect(viewerGet.isOk()).toBe(true);
    expect(viewerGet.dataOrThrow().canWrite).toBe(false);
  });

  it("non-participant gets NOT_FOUND on every route", async () => {
    const outsider = makeUseCases(outsiderId);
    const list = await outsider.list.execute({ uri: playUri });
    expect(list.isFailure()).toBe(true);
    expect(list.errorOrThrow().code).toBe("NOT_FOUND");
    const created = await outsider.create.execute({ uri: playUri, title: "X" });
    expect(created.isFailure()).toBe(true);
    expect(created.errorOrThrow().code).toBe("NOT_FOUND");
  });

  it("archived pages are hidden from non-admins", async () => {
    const owner = makeUseCases(ownerId);
    const viewer = makeUseCases(viewerId);
    const ownerList = await owner.list.execute({ uri: playUri });
    expect(ownerList.dataOrThrow().pages.some((p) => p.slug === "archived")).toBe(true);
    const viewerList = await viewer.list.execute({ uri: playUri });
    expect(viewerList.dataOrThrow().canAdmin).toBe(false);
    expect(viewerList.dataOrThrow().pages.some((p) => p.slug === "archived")).toBe(false);
    const viewerArchived = await viewer.get.execute({ uri: playUri, slug: "archived" });
    expect(viewerArchived.isFailure()).toBe(true);
    expect(viewerArchived.errorOrThrow().code).toBe("NOT_FOUND");

    // moving a page (with a child) under Archived hides the whole subtree from non-admins
    const archivedPage = ownerList.dataOrThrow().pages.find((p) => p.slug === "archived")!;
    const toArchive = await owner.create.execute({ uri: playUri, title: "To archive" });
    const toArchiveId = toArchive.dataOrThrow().page.id;
    const child = await owner.create.execute({
      uri: playUri,
      title: "Child of archived",
      parentId: toArchiveId,
    });
    expect(child.isOk()).toBe(true);
    const moved = await owner.update.execute({
      uri: playUri,
      pageId: toArchiveId,
      archived: true,
      parentId: archivedPage.id,
    });
    expect(moved.isOk()).toBe(true);
    expect(moved.dataOrThrow().page.parentId).toBe(archivedPage.id);

    const viewerList2 = await viewer.list.execute({ uri: playUri });
    const viewerSlugs = viewerList2.dataOrThrow().pages.map((p) => p.slug);
    expect(viewerSlugs).not.toContain("to-archive");
    expect(viewerSlugs).not.toContain("child-of-archived");
    const viewerChild = await viewer.get.execute({ uri: playUri, slug: "child-of-archived" });
    expect(viewerChild.isFailure()).toBe(true);
    expect(viewerChild.errorOrThrow().code).toBe("NOT_FOUND");
    // ...while the admin still sees the whole subtree under Archived
    const ownerList2 = await owner.list.execute({ uri: playUri });
    expect(ownerList2.dataOrThrow().pages.some((p) => p.slug === "child-of-archived")).toBe(true);
  });

  it("admin delete cascades to descendants (reported) and frees the slug", async () => {
    const owner = makeUseCases(ownerId);
    // create a child under "characters"
    const list = await owner.list.execute({ uri: playUri });
    const charactersPage = list.dataOrThrow().pages.find((p) => p.slug === "characters");
    const child = await owner.create.execute({
      uri: playUri,
      title: "Child page",
      parentId: charactersPage?.id,
    });
    expect(child.isOk()).toBe(true);
    const childId = child.dataOrThrow().page.id;

    // deleting "characters" cascades to DORANTE subpage + child
    const del = await owner.remove.execute({ uri: playUri, pageId: charactersPage!.id });
    expect(del.isOk()).toBe(true);
    expect(del.dataOrThrow().deletedDescendants).toBe(2);

    const after = await owner.list.execute({ uri: playUri });
    expect(after.dataOrThrow().pages.some((p) => p.slug === "characters")).toBe(false);
    expect(after.dataOrThrow().pages.some((p) => p.id === childId)).toBe(false);

    // slug "characters" is reusable after deletion
    const recreated = await owner.create.execute({ uri: playUri, title: "Characters" });
    expect(recreated.isOk()).toBe(true);
    expect(recreated.dataOrThrow().page.slug).toBe("characters");
  });

  it("admin can archive (soft delete) and unarchive a page via update", async () => {
    const owner = makeUseCases(ownerId);
    const created = await owner.create.execute({ uri: playUri, title: "Temp page" });
    const pageId = created.dataOrThrow().page.id;
    const archived = await owner.update.execute({ uri: playUri, pageId, archived: true });
    expect(archived.isOk()).toBe(true);
    expect(archived.dataOrThrow().page.archived).toBe(true);
    // hidden from the owner's non-admin view? owner is admin, so still listed;
    // check via viewer
    const viewer = makeUseCases(viewerId);
    const viewerList = await viewer.list.execute({ uri: playUri });
    expect(viewerList.dataOrThrow().pages.some((p) => p.id === pageId)).toBe(false);
    const back = await owner.update.execute({ uri: playUri, pageId, archived: false });
    expect(back.dataOrThrow().page.archived).toBe(false);
  });
});
