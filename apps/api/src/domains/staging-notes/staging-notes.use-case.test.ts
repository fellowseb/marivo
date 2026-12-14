import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { StagingNotesRepository } from "./staging-notes.repository.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { CreateNotesPageUseCase } from "./create-notes-page.use-case.ts";
import { SaveNotesPageContentUseCase } from "./save-notes-page-content.use-case.ts";
import { DeleteNotesPageUseCase } from "./delete-notes-page.use-case.ts";

const ctx = { get: () => ({ userId: 1 }) } as unknown as UserContextService;

function mockUserPlays(permissions: Record<string, boolean>) {
  return {
    checkPlayPermission: vi.fn(async ({ permission }: { permission: string }) =>
      permissions[permission] ? Result.ok(undefined) : Result.failure(new PlayAccessForbidden()),
    ),
  } as unknown as UserPlaysRepository;
}

const samplePage = {
  id: "10000000-0000-4000-8000-000000000001",
  playId: 1,
  slug: "home",
  title: "Home",
  icon: "web",
  description: "",
  parentId: null,
  position: 0,
  archived: false,
  content: { time: 0, version: "2.28.2", blocks: [] },
  relatedEntityType: null,
  relatedEntityId: null,
  lastModifiedDate: new Date(0),
  createdDate: new Date(0),
};

describe("CreateNotesPageUseCase (unit)", () => {
  it("happy path: admin creates a page with a derived slug", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      createPage: vi.fn().mockResolvedValue({ ...samplePage, slug: "my-page", title: "My page" }),
    } as unknown as StagingNotesRepository;
    const useCase = new CreateNotesPageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesAdmin: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", title: "My page" });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().page.slug).toBe("my-page");
    expect(notesRepository.createPage).toHaveBeenCalledWith(
      expect.objectContaining({ playId: 1, title: "My page" }),
    );
  });

  it("error: writer (no admin) is forbidden", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn(),
      createPage: vi.fn(),
    } as unknown as StagingNotesRepository;
    const useCase = new CreateNotesPageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesWrite: true, stagingNotesAdmin: false }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", title: "X" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
    expect(notesRepository.createPage).not.toHaveBeenCalled();
  });

  it("error: unknown play is NOT_FOUND", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("u"))),
      createPage: vi.fn(),
    } as unknown as StagingNotesRepository;
    const useCase = new CreateNotesPageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesAdmin: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", title: "X" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });
});

describe("SaveNotesPageContentUseCase (unit)", () => {
  const doc = { time: 1, version: "2.28.2", blocks: [] };

  it("happy path: writer saves content", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      savePageContent: vi.fn().mockResolvedValue(Result.ok(new Date(0))),
    } as unknown as StagingNotesRepository;
    const useCase = new SaveNotesPageContentUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesWrite: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", pageId: samplePage.id, content: doc });
    expect(res.isOk()).toBe(true);
  });

  it("error: reader (no write) is forbidden; admin without write still allowed", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      savePageContent: vi.fn().mockResolvedValue(Result.ok(new Date(0))),
    } as unknown as StagingNotesRepository;
    const reader = new SaveNotesPageContentUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesRead: true }),
      ctx,
    );
    const res = await reader.execute({ uri: "u", pageId: samplePage.id, content: doc });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");

    const adminOnly = new SaveNotesPageContentUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesAdmin: true, stagingNotesWrite: false }),
      ctx,
    );
    const res2 = await adminOnly.execute({ uri: "u", pageId: samplePage.id, content: doc });
    expect(res2.isOk()).toBe(true);
  });
});

describe("DeleteNotesPageUseCase (unit)", () => {
  it("happy path: reports cascade descendant count; error when page missing", async () => {
    const notesRepository = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(1)),
      countDescendants: vi.fn().mockResolvedValue(3),
      deletePage: vi.fn().mockResolvedValue(Result.ok(undefined)),
    } as unknown as StagingNotesRepository;
    const useCase = new DeleteNotesPageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesAdmin: true }),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", pageId: samplePage.id });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().deletedDescendants).toBe(3);

    const missing = {
      ...notesRepository,
      deletePage: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("x"))),
    } as unknown as StagingNotesRepository;
    const useCase2 = new DeleteNotesPageUseCase(
      missing,
      mockUserPlays({ stagingNotesAdmin: true }),
      ctx,
    );
    const res2 = await useCase2.execute({ uri: "u", pageId: samplePage.id });
    expect(res2.isFailure()).toBe(true);
    expect(res2.errorOrThrow().code).toBe("NOT_FOUND");
  });
});
