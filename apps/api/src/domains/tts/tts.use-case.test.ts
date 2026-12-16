import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import type { UserContextService } from "../../shared/use-case.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { GetTtsProgressUseCase } from "./get-tts-progress.use-case.ts";
import { WorkerGetUploadUrlUseCase, InvalidTtsKeyError } from "./worker-get-upload-url.use-case.ts";
import { WorkerUpsertClipUseCase } from "./worker-upsert-clip.use-case.ts";

vi.mock("../../infra/storage.ts", () => ({
  TTS_CACHE_BUCKET: "marivo-tts-cache",
  getStorage: () => ({
    presignUpload: vi.fn().mockResolvedValue("http://garage/signed-put"),
    presignDownload: vi.fn().mockResolvedValue("http://garage/signed-get"),
  }),
}));

const ctx = { get: () => ({ userId: 1 }) } as unknown as UserContextService;

function mockTtsRepository(overrides: Record<string, unknown> = {}) {
  return {
    getPlayIdByUri: vi.fn().mockResolvedValue(Result.ok(211)),
    getPlayTtsVoice: vi.fn().mockResolvedValue("default"),
    progressForPlay: vi
      .fn()
      .mockResolvedValue({ totalLines: 5, readyLines: 3, pendingLines: 0, failedLines: 0 }),
    upsertClip: vi.fn().mockResolvedValue({ id: "clip-1" }),
    ...overrides,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function mockUserPlaysRepository(overrides: Record<string, unknown> = {}) {
  return {
    checkPlayPermission: vi.fn().mockResolvedValue(Result.ok(undefined)),
    ...overrides,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("GetTtsProgressUseCase", () => {
  it("returns progress + voice on happy path", async () => {
    const uc = new GetTtsProgressUseCase(mockTtsRepository(), mockUserPlaysRepository(), ctx);
    const res = await uc.execute({ uri: "play-uri" });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow()).toEqual({
      progress: { totalLines: 5, readyLines: 3, pendingLines: 0, failedLines: 0 },
      voice: "default",
    });
  });

  it("fails when the user lacks scriptRead on the play", async () => {
    const uc = new GetTtsProgressUseCase(
      mockTtsRepository(),
      mockUserPlaysRepository({
        checkPlayPermission: vi.fn().mockResolvedValue(Result.failure(new PlayAccessForbidden())),
      }),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
  });

  it("fails with PlayNotFound for an unknown uri", async () => {
    const uc = new GetTtsProgressUseCase(
      mockTtsRepository({
        getPlayIdByUri: vi.fn().mockResolvedValue(Result.failure(new PlayNotFound("nope"))),
      }),
      mockUserPlaysRepository(),
      ctx,
    );
    const res = await uc.execute({ uri: "nope" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow()).toBeInstanceOf(PlayNotFound);
  });

  it("enqueues a deduped render-play-tts job when clips are missing (#326)", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const broker = { publish } as unknown as import("../../infra/message-broker.ts").MessageBroker;
    const uc = new GetTtsProgressUseCase(
      mockTtsRepository({
        progressForPlay: vi.fn().mockResolvedValue({
          totalLines: 10,
          readyLines: 3,
          pendingLines: 0,
          failedLines: 0,
        }),
      }),
      mockUserPlaysRepository(),
      ctx,
      broker,
    );
    await uc.execute({ uri: "play-uri" });
    expect(publish).toHaveBeenCalledWith(
      "render-play-tts",
      { uri: "play-uri" },
      { jobId: "render-play-tts-play-uri" },
    );
  });

  it("does not enqueue when everything is rendered or in-flight", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const broker = { publish } as unknown as import("../../infra/message-broker.ts").MessageBroker;
    const uc = new GetTtsProgressUseCase(
      mockTtsRepository({
        progressForPlay: vi.fn().mockResolvedValue({
          totalLines: 10,
          readyLines: 8,
          pendingLines: 2,
          failedLines: 0,
        }),
      }),
      mockUserPlaysRepository(),
      ctx,
      broker,
    );
    await uc.execute({ uri: "play-uri" });
    expect(publish).not.toHaveBeenCalled();
  });

  it("does not re-enqueue when some clips failed (device fallback covers them)", async () => {
    const publish = vi.fn().mockResolvedValue(undefined);
    const broker = { publish } as unknown as import("../../infra/message-broker.ts").MessageBroker;
    const uc = new GetTtsProgressUseCase(
      mockTtsRepository({
        progressForPlay: vi.fn().mockResolvedValue({
          totalLines: 10,
          readyLines: 9,
          pendingLines: 0,
          failedLines: 1,
        }),
      }),
      mockUserPlaysRepository(),
      ctx,
      broker,
    );
    await uc.execute({ uri: "play-uri" });
    expect(publish).not.toHaveBeenCalled();
  });
});

describe("WorkerGetUploadUrlUseCase", () => {
  it("rejects keys outside plays/<playId>/ or with traversal", async () => {
    const uc = new WorkerGetUploadUrlUseCase(ctx);
    for (const key of ["other-play/x.mp3", "plays/211/../secret.mp3", "/plays/211/x.mp3"]) {
      const res = await uc.execute({ playId: 211, key });
      expect(res.isFailure()).toBe(true);
      expect(res.errorOrThrow()).toBeInstanceOf(InvalidTtsKeyError);
    }
  });

  it("presigns a valid key into the tts-cache bucket", async () => {
    const uc = new WorkerGetUploadUrlUseCase(ctx);
    const res = await uc.execute({ playId: 211, key: "plays/211/lines/abc.mp3" });
    expect(res.isOk()).toBe(true);
    const out = res.dataOrThrow();
    expect(out.url).toBe("http://garage/signed-put");
    expect(out.bucket).toBe("marivo-tts-cache");
    expect(out.key).toBe("plays/211/lines/abc.mp3");
  });
});

describe("WorkerUpsertClipUseCase", () => {
  it("delegates to the repository and returns the clip", async () => {
    const repo = mockTtsRepository();
    const uc = new WorkerUpsertClipUseCase(repo, ctx);
    const res = await uc.execute({
      playId: 211,
      lineId: "50000000-0000-4000-8000-000000000001",
      textHash: "a".repeat(64),
      voice: "default",
      bucket: "marivo-tts-cache",
      audioKey: "plays/211/lines/x.mp3",
      bytes: 100,
      durationMs: null,
      status: "ready",
    });
    expect(res.isOk()).toBe(true);
    expect(repo.upsertClip).toHaveBeenCalledOnce();
  });
});
