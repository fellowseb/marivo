import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { StagingNotesRepository } from "./staging-notes.repository.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { Storage } from "../../infra/storage.ts";
import { GetNotesImageUploadUrlUseCase } from "./get-notes-image-upload-url.use-case.ts";
import { NOTES_IMAGES_BUCKET } from "../../infra/storage.ts";

const ctx = { get: () => ({ userId: 1 }) } as unknown as UserContextService;

function mockUserPlays(permissions: Record<string, boolean>) {
  return {
    checkPlayPermission: vi.fn(async ({ permission }: { permission: string }) =>
      permissions[permission] ? Result.ok(undefined) : Result.failure(new PlayAccessForbidden()),
    ),
  } as unknown as UserPlaysRepository;
}

function mockStorage() {
  return {
    presignPublicUpload: vi.fn().mockResolvedValue("https://garage-public/presigned-put"),
    publicUrl: vi.fn(
      (bucket: string, key: string) => `http://${bucket}.web.garage.localhost:3902/${key}`,
    ),
  } as unknown as Storage;
}

describe("GetNotesImageUploadUrlUseCase (unit)", () => {
  const notesRepository = {
    getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(211)),
  } as unknown as StagingNotesRepository;

  it("happy path: writer gets a presigned PUT + public url scoped to the play", async () => {
    const storage = mockStorage();
    const useCase = new GetNotesImageUploadUrlUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesWrite: true }),
      storage,
      ctx,
    );
    const res = await useCase.execute({
      uri: "u",
      fileName: "photo.png",
      contentType: "image/png",
    });
    expect(res.isOk()).toBe(true);
    const out = res.dataOrThrow();
    expect(out.uploadUrl).toBe("https://garage-public/presigned-put");
    expect(out.key).toMatch(/^plays\/211\/notes\/[0-9a-f-]{36}\.png$/);
    expect(out.publicUrl).toBe(
      `http://${NOTES_IMAGES_BUCKET}.web.garage.localhost:3902/${out.key}`,
    );
    expect(storage.presignPublicUpload).toHaveBeenCalledWith(
      NOTES_IMAGES_BUCKET,
      out.key,
      expect.any(Number),
      "image/png",
    );
    // the stored key never contains the client-supplied file name
    expect(out.key).not.toContain("photo");
  });

  it("error: reader without stagingNotesWrite is forbidden", async () => {
    const storage = mockStorage();
    const useCase = new GetNotesImageUploadUrlUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesRead: true, stagingNotesWrite: false }),
      storage,
      ctx,
    );
    const res = await useCase.execute({ uri: "u", fileName: "x.png", contentType: "image/png" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
    expect(storage.presignPublicUpload).not.toHaveBeenCalled();
  });

  it("error: non-participant gets NOT_FOUND", async () => {
    const notFoundPlays = {
      checkPlayPermission: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("u"))),
    } as unknown as UserPlaysRepository;
    const useCase = new GetNotesImageUploadUrlUseCase(
      notesRepository,
      notFoundPlays,
      mockStorage(),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", fileName: "x.webp", contentType: "image/webp" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });

  it("error: play unknown to the notes repository", async () => {
    const notFoundNotes = {
      getPlayIdByUri: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("u"))),
    } as unknown as StagingNotesRepository;
    const useCase = new GetNotesImageUploadUrlUseCase(
      notFoundNotes,
      mockUserPlays({ stagingNotesWrite: true }),
      mockStorage(),
      ctx,
    );
    const res = await useCase.execute({ uri: "u", fileName: "x.gif", contentType: "image/gif" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });
});
