import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { StagingNotesRepository } from "./staging-notes.repository.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { Storage } from "../../infra/storage.ts";
import { UploadNotesImageUseCase, MAX_NOTES_IMAGE_BYTES } from "./upload-notes-image.use-case.ts";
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
    upload: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn(
      (bucket: string, key: string) => `http://${bucket}.web.garage.localhost:3902/${key}`,
    ),
  } as unknown as Storage;
}

const notesRepository = {
  getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(211)),
} as unknown as StagingNotesRepository;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

describe("UploadNotesImageUseCase (unit)", () => {
  it("happy path: writer uploads to a play-scoped uuid key and gets the public url", async () => {
    const storage = mockStorage();
    const useCase = new UploadNotesImageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesWrite: true }),
      storage,
      ctx,
    );
    const res = await useCase.execute({
      uri: "u",
      fileName: "../../etc/passwd.png",
      contentType: "image/png",
      data: PNG,
    });
    expect(res.isOk()).toBe(true);
    const out = res.dataOrThrow();
    expect(out.key).toMatch(/^plays\/211\/notes\/[0-9a-f-]{36}\.png$/);
    expect(out.key).not.toContain("..");
    expect(out.key).not.toContain("passwd");
    expect(out.url).toBe(`http://${NOTES_IMAGES_BUCKET}.web.garage.localhost:3902/${out.key}`);
    expect(storage.upload).toHaveBeenCalledWith(NOTES_IMAGES_BUCKET, out.key, expect.anything());
  });

  it("error: reader without stagingNotesWrite is forbidden, nothing uploaded", async () => {
    const storage = mockStorage();
    const useCase = new UploadNotesImageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesRead: true, stagingNotesWrite: false }),
      storage,
      ctx,
    );
    const res = await useCase.execute({
      uri: "u",
      fileName: "x.png",
      contentType: "image/png",
      data: PNG,
    });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("error: unsupported content type and oversize are BAD_REQUEST", async () => {
    const storage = mockStorage();
    const useCase = new UploadNotesImageUseCase(
      notesRepository,
      mockUserPlays({ stagingNotesWrite: true }),
      storage,
      ctx,
    );
    const svg = await useCase.execute({
      uri: "u",
      fileName: "x.svg",
      contentType: "image/svg+xml",
      data: PNG,
    });
    expect(svg.isFailure()).toBe(true);
    expect(svg.errorOrThrow().code).toBe("BAD_REQUEST");

    const big = await useCase.execute({
      uri: "u",
      fileName: "big.png",
      contentType: "image/png",
      data: Buffer.alloc(MAX_NOTES_IMAGE_BYTES + 1),
    });
    expect(big.isFailure()).toBe(true);
    expect(big.errorOrThrow().code).toBe("BAD_REQUEST");
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("error: non-participant gets NOT_FOUND", async () => {
    const notFoundPlays = {
      checkPlayPermission: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("u"))),
    } as unknown as UserPlaysRepository;
    const useCase = new UploadNotesImageUseCase(notesRepository, notFoundPlays, mockStorage(), ctx);
    const res = await useCase.execute({
      uri: "u",
      fileName: "x.webp",
      contentType: "image/webp",
      data: PNG,
    });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("NOT_FOUND");
  });
});
