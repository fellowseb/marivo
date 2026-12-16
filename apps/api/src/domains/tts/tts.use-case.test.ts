import { describe, it, expect, vi } from "vitest";
import { Result } from "@marivo/utils";
import type { UserContextService } from "../../shared/use-case.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { GetTtsProgressUseCase } from "./get-tts-progress.use-case.ts";
import { GetLineAudioUseCase } from "./get-line-audio.use-case.ts";
import { WorkerListPlayLinesUseCase } from "./worker-list-play-lines.use-case.ts";
import { StreamLineAudioUseCase, TtsClipNotReady } from "./stream-line-audio.use-case.ts";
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
    listHeadingsForTts: vi.fn().mockResolvedValue([]),
    getLatestReadyClipForLine: vi.fn().mockResolvedValue(null),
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

describe("GetLineAudioUseCase", () => {
  const CLIP = {
    id: "clip-1",
    playId: 211,
    lineId: "l1",
    textHash: "abc",
    voice: "default",
    bucket: "marivo-tts-cache",
    audioKey: "plays/211/lines/l1/abc.mp3",
    bytes: 1234,
    durationMs: null,
    status: "ready",
    errorMessage: "",
  };

  it("returns the clip + the API-relative /tts-audio streaming url (not a presigned Garage url)", async () => {
    const uc = new GetLineAudioUseCase(
      mockTtsRepository({ getCurrentClip: vi.fn().mockResolvedValue(CLIP) }),
      mockUserPlaysRepository(),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1" });
    expect(res.isOk()).toBe(true);
    const data = res.dataOrThrow();
    expect(data.clip).toEqual(CLIP);
    expect(data.url).toBe("/tts-audio?uri=play-uri&lineId=l1");
  });

  it("returns null clip/url when no clip is ready (device fallback)", async () => {
    const uc = new GetLineAudioUseCase(
      mockTtsRepository({ getCurrentClip: vi.fn().mockResolvedValue(null) }),
      mockUserPlaysRepository(),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1" });
    expect(res.dataOrThrow()).toEqual({ clip: null, url: null });
  });

  it("announce=true falls back to the latest ready clip of the heading line and adds &announce=1", async () => {
    const uc = new GetLineAudioUseCase(
      mockTtsRepository({
        getCurrentClip: vi.fn().mockResolvedValue(null),
        getLatestReadyClipForLine: vi.fn().mockResolvedValue(CLIP),
      }),
      mockUserPlaysRepository(),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1", announce: true });
    expect(res.dataOrThrow().clip).toEqual(CLIP);
    expect(res.dataOrThrow().url).toBe("/tts-audio?uri=play-uri&lineId=l1&announce=1");
  });
});

describe("WorkerListPlayLinesUseCase announcements (#326)", () => {
  it("computes heading paths in order, excluding the Title (level 0)", async () => {
    const uc = new WorkerListPlayLinesUseCase(
      mockTtsRepository({
        listPlayLinesForTts: vi
          .fn()
          .mockResolvedValue([
            {
              lineId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              text: "To be",
              lineType: "chartext",
              characters: [],
            },
          ]),
        listHeadingsForTts: vi.fn().mockResolvedValue([
          { lineId: "aaaaaaa0-aaaa-4aaa-8aaa-aaaaaaaaaaa0", text: "The Play", headingLevel: 0 },
          { lineId: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1", text: "Act I", headingLevel: 1 },
          { lineId: "aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2", text: "Scene 1", headingLevel: 2 },
          { lineId: "aaaaaaa3-aaaa-4aaa-8aaa-aaaaaaaaaaa3", text: "Act II", headingLevel: 1 },
        ]),
      }),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri" });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().announcements).toEqual([
      { lineId: "aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1", text: "Act I" },
      { lineId: "aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2", text: "Act I Scene 1" },
      { lineId: "aaaaaaa3-aaaa-4aaa-8aaa-aaaaaaaaaaa3", text: "Act II" },
    ]);
  });
});

describe("StreamLineAudioUseCase (GET /tts-audio, #326)", () => {
  const CLIP = {
    id: "clip-1",
    playId: 211,
    lineId: "l1",
    textHash: "abc",
    voice: "default",
    bucket: "marivo-tts-cache",
    audioKey: "plays/211/lines/l1/abc.mp3",
    bytes: 4,
    durationMs: null,
    status: "ready",
    errorMessage: "",
  };

  function mockStorage() {
    return {
      downloadBytes: vi.fn().mockResolvedValue(Buffer.from([1, 2, 3, 4])),
    } as unknown as import("../../infra/storage.ts").Storage;
  }

  it("streams the ready clip's bytes as audio/mpeg", async () => {
    const storage = mockStorage();
    const uc = new StreamLineAudioUseCase(
      mockTtsRepository({ getCurrentClip: vi.fn().mockResolvedValue(CLIP) }),
      mockUserPlaysRepository(),
      storage,
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1" });
    expect(res.isOk()).toBe(true);
    const data = res.dataOrThrow();
    expect(data.contentType).toBe("audio/mpeg");
    expect([...data.audio]).toEqual([1, 2, 3, 4]);
    expect(storage.downloadBytes).toHaveBeenCalledWith("marivo-tts-cache", CLIP.audioKey);
  });

  it("fails with TtsClipNotReady (404) when no clip is ready", async () => {
    const uc = new StreamLineAudioUseCase(
      mockTtsRepository({ getCurrentClip: vi.fn().mockResolvedValue(null) }),
      mockUserPlaysRepository(),
      mockStorage(),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow()).toBeInstanceOf(TtsClipNotReady);
    expect(res.errorOrThrow().httpStatus()).toBe(404);
  });

  it("fails with PlayAccessForbidden without scriptRead", async () => {
    const uc = new StreamLineAudioUseCase(
      mockTtsRepository(),
      mockUserPlaysRepository({
        checkPlayPermission: vi.fn().mockResolvedValue(Result.failure(new PlayAccessForbidden())),
      }),
      mockStorage(),
      ctx,
    );
    const res = await uc.execute({ uri: "play-uri", lineId: "l1" });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow()).toBeInstanceOf(PlayAccessForbidden);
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
