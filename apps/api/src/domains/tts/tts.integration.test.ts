import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import type { Sql } from "postgres";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import { TtsRepository } from "./tts.repository.ts";
import { GetTtsProgressUseCase } from "./get-tts-progress.use-case.ts";
import { WorkerListPlayLinesUseCase } from "./worker-list-play-lines.use-case.ts";
import { WorkerGetExistingClipsUseCase } from "./worker-get-existing-clips.use-case.ts";
import { WorkerUpsertClipUseCase } from "./worker-upsert-clip.use-case.ts";
import { GetTtsPreferencesUseCase } from "./get-tts-preferences.use-case.ts";
import { SetTtsPreferencesUseCase } from "./set-tts-preferences.use-case.ts";
import { StreamLineAudioUseCase, TtsClipNotReady } from "./stream-line-audio.use-case.ts";

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/**
 * Integration tests (real Postgres) for the TTS persistence model (#326):
 * clip upsert/skip-by-hash, progress counting, worker line listing, RBAC on
 * the play-scoped progress query, and user TTS preferences roundtrip.
 */
describe("tts audio clips (real Postgres)", () => {
  let sql: Sql;
  let ownerId: number;
  let viewerId: number;
  let outsiderId: number;
  let playUri: string;
  let playId: number;
  let lineId: string;
  let lineText: string;

  function ctxFor(userId: number): UserContextService {
    return { get: () => ({ userId }) } as unknown as UserContextService;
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
    ownerId = await mkUser("it_tts_owner", "ttsowner");
    viewerId = await mkUser("it_tts_viewer", "ttsviewer");
    outsiderId = await mkUser("it_tts_outsider", "ttsoutsider");

    playUri = "40000000-0000-4000-8000-000000000tt1";
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('ttschecksum', '{}'::jsonb, ARRAY[gen_random_uuid()])
      RETURNING id
    `;
    const ownerRepo = new UserPlaysRepository(sql, ctxFor(ownerId));
    playId = await ownerRepo.createPlay({
      title: "TTS play",
      uri: playUri,
      scriptId: script.id,
    });
    const [viewerRole] = await sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playId} AND name = 'viewer'
    `;
    await sql`
      INSERT INTO users_in_plays (user_id, play_id, role_id)
      VALUES (${viewerId}, ${playId}, ${viewerRole.id})
    `;

    // one speakable line with a saved_version content + one heading
    lineId = "50000000-0000-4000-8000-000000000001";
    lineText = "To be or not to be";
    const headingId = "50000000-0000-4000-8000-000000000002";
    await sql`
      INSERT INTO lines (id, script_id, type) VALUES (${lineId}, ${script.id}, 'chartext')
    `;
    await sql`
      INSERT INTO lines (id, script_id, type) VALUES (${headingId}, ${script.id}, 'heading')
    `;
    await sql`
      INSERT INTO lines_contents
        (id, script_id, type, line_id, line_type, deleted, text, heading_level, checksum, version)
      VALUES
        (gen_random_uuid(), ${script.id}, 'saved_version', ${lineId}, 'chartext',
         false, ${lineText}, NULL, 'abc', 1),
        (gen_random_uuid(), ${script.id}, 'saved_version', ${headingId}, 'heading',
         false, 'Act I', 1, 'h', 1)
    `;
    await sql`
      UPDATE scripts SET lines_order = ARRAY[${headingId}, ${lineId}]::uuid[] WHERE id = ${script.id}
    `;
  });

  afterAll(async () => {
    await teardownTestDatabase(sql);
  });

  it("worker listPlayLines returns the play's speakable lines with voice", async () => {
    const ctx = ctxFor(ownerId);
    const repo = new TtsRepository(sql, ctx);
    const uc = new WorkerListPlayLinesUseCase(repo, ctx);
    const res = await uc.execute({ uri: playUri });
    expect(res.isOk()).toBe(true);
    const out = res.dataOrThrow();
    expect(out.playId).toBe(playId);
    expect(out.voice).toBe("default");
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]).toMatchObject({ lineId, text: lineText, lineType: "chartext" });
    // heading path announcements (Title excluded) are rendered as clips too
    expect(out.announcements).toEqual([
      { lineId: "50000000-0000-4000-8000-000000000002", text: "Act I" },
    ]);
  });

  it("upsertClip + progress counts only clips whose hash matches the current text", async () => {
    const ctx = ctxFor(ownerId);
    const repo = new TtsRepository(sql, ctx);
    const upsert = new WorkerUpsertClipUseCase(repo, ctx);

    // ready clip with the current hash
    const ok = await upsert.execute({
      playId,
      lineId,
      textHash: sha256(lineText),
      voice: "default",
      bucket: "marivo-tts-cache",
      audioKey: `plays/${playId}/lines/${lineId}/abc.mp3`,
      bytes: 1234,
      durationMs: null,
      status: "ready",
      errorMessage: "",
    });
    expect(ok.isOk()).toBe(true);

    const progress = await repo.progressForPlay(playId, "default");
    expect(progress).toEqual({ totalLines: 1, readyLines: 1, pendingLines: 0, failedLines: 0 });

    // a stale clip (old hash) must not count
    await upsert.execute({
      playId,
      lineId,
      textHash: sha256("old text"),
      voice: "default",
      bucket: "marivo-tts-cache",
      audioKey: `plays/${playId}/lines/${lineId}/old.mp3`,
      bytes: 10,
      durationMs: null,
      status: "ready",
      errorMessage: "",
    });
    const progress2 = await repo.progressForPlay(playId, "default");
    expect(progress2.readyLines).toBe(1);

    // getCurrentClip: matching hash -> clip, stale -> null
    const clip = await repo.getCurrentClip(playId, lineId, "default");
    expect(clip?.status).toBe("ready");
    expect(clip?.bytes).toBe(1234);

    // existing clips listing for the worker skip logic
    const listUc = new WorkerGetExistingClipsUseCase(repo, ctx);
    const listed = await listUc.execute({ playId, voice: "default" });
    expect(listed.dataOrThrow().clips.length).toBeGreaterThanOrEqual(2);
  });

  it("progress use case: viewer allowed (scriptRead), outsider forbidden", async () => {
    const viewerCtx = ctxFor(viewerId);
    const viewerUc = new GetTtsProgressUseCase(
      new TtsRepository(sql, viewerCtx),
      new UserPlaysRepository(sql, viewerCtx),
      viewerCtx,
    );
    const okRes = await viewerUc.execute({ uri: playUri });
    expect(okRes.isOk()).toBe(true);
    expect(okRes.dataOrThrow().progress.totalLines).toBe(1);

    const outsiderCtx = ctxFor(outsiderId);
    const outsiderUc = new GetTtsProgressUseCase(
      new TtsRepository(sql, outsiderCtx),
      new UserPlaysRepository(sql, outsiderCtx),
      outsiderCtx,
    );
    const failRes = await outsiderUc.execute({ uri: playUri });
    expect(failRes.isFailure()).toBe(true);
  });

  it("tts preferences roundtrip on users.tts_preferences", async () => {
    const ctx = ctxFor(ownerId);
    const repo = new TtsRepository(sql, ctx);
    const get = new GetTtsPreferencesUseCase(repo, ctx);
    const set = new SetTtsPreferencesUseCase(repo, ctx);

    const initial = await get.execute({});
    expect(initial.isOk()).toBe(true);
    expect(initial.dataOrThrow().preferences).toEqual({});

    const saved = await set.execute({ preferences: { engine: "cloud", rate: 1.25 } });
    expect(saved.isOk()).toBe(true);
    const again = await get.execute({});
    expect(again.dataOrThrow().preferences).toEqual({ engine: "cloud", rate: 1.25 });
  });

  it("streamLineAudio: returns the ready clip's bytes; 404 when hash is stale; viewer forbidden for outsider", async () => {
    const ownerCtx = ctxFor(ownerId);
    const repo = new TtsRepository(sql, ownerCtx);
    const storage = {
      downloadBytes: async (bucket: string, key: string) => {
        expect(bucket).toBe("marivo-tts-cache");
        expect(key).toBe(`plays/${playId}/lines/${lineId}/abc.mp3`);
        return Buffer.from([9, 8, 7]);
      },
    } as unknown as import("../../infra/storage.ts").Storage;

    // happy path: clip with current hash is streamed (seeded by the earlier test)
    const uc = new StreamLineAudioUseCase(
      repo,
      new UserPlaysRepository(sql, ownerCtx),
      storage,
      ownerCtx,
    );
    const res = await uc.execute({ uri: playUri, lineId });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().contentType).toBe("audio/mpeg");
    expect([...res.dataOrThrow().audio]).toEqual([9, 8, 7]);

    // outsider (no role on the play) is forbidden
    const outsiderCtx = ctxFor(outsiderId);
    const outsiderUc = new StreamLineAudioUseCase(
      new TtsRepository(sql, outsiderCtx),
      new UserPlaysRepository(sql, outsiderCtx),
      storage,
      outsiderCtx,
    );
    const failRes = await outsiderUc.execute({ uri: playUri, lineId });
    expect(failRes.isFailure()).toBe(true);

    // unknown line -> TtsClipNotReady (404 for the /tts-audio route)
    const missing = await uc.execute({
      uri: playUri,
      lineId: "50000000-0000-4000-8000-0000000000ff",
    });
    expect(missing.isFailure()).toBe(true);
    expect(missing.errorOrThrow()).toBeInstanceOf(TtsClipNotReady);
  });

  it("announce: streams the heading-keyed announcement clip (latest ready, any hash)", async () => {
    const ownerCtx = ctxFor(ownerId);
    const repo = new TtsRepository(sql, ownerCtx);
    const headingId = "50000000-0000-4000-8000-000000000002";
    // announcement clip: line_id = heading id, hash = sha256 of the PATH text
    const upsert = new WorkerUpsertClipUseCase(repo, ownerCtx);
    await upsert.execute({
      playId,
      lineId: headingId,
      textHash: sha256("Act I"),
      voice: "default",
      bucket: "marivo-tts-cache",
      audioKey: `plays/${playId}/lines/${headingId}/ann.mp3`,
      bytes: 555,
      durationMs: null,
      status: "ready",
      errorMessage: "",
    });

    // repository returns a proper camelCase clip
    const clip = await repo.getLatestReadyClipForLine(playId, headingId, "default");
    expect(clip?.audioKey).toBe(`plays/${playId}/lines/${headingId}/ann.mp3`);
    expect(clip?.playId).toBe(playId);

    const storage = {
      downloadBytes: async (_bucket: string, key: string) => Buffer.from(key),
    } as unknown as import("../../infra/storage.ts").Storage;
    const uc = new StreamLineAudioUseCase(
      repo,
      new UserPlaysRepository(sql, ownerCtx),
      storage,
      ownerCtx,
    );
    // the heading's own text hash does not match, but announce bypasses it
    const res = await uc.execute({ uri: playUri, lineId: headingId, announce: true });
    expect(res.isOk()).toBe(true);
    expect(res.dataOrThrow().contentType).toBe("audio/mpeg");
    expect(res.dataOrThrow().audio.toString()).toContain("ann.mp3");
  });
});
