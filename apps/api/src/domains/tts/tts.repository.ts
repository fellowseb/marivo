import { Result } from "@marivo/utils";
import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import { InternalServerError } from "../../shared/error.ts";
import { PlayNotFound } from "../plays/user-plays.repository.ts";
import {
  TtsPreferencesSchema,
  type TtsAudioClip,
  type TtsClipStatus,
  type TtsPlayLine,
  type TtsPreferences,
  type TtsProgress,
} from "./tts.models.ts";
import { UserNotFound } from "../user-preferences/user-preferences.repository.ts";

/** postgres.js may return jsonb either parsed or as a raw string */
function parseJsonb(value: unknown): unknown {
  let v = value;
  while (typeof v === "string") v = JSON.parse(v);
  return v;
}

interface ClipRow {
  id: string;
  play_id: number;
  line_id: string;
  text_hash: string;
  voice: string;
  bucket: string;
  audio_key: string;
  bytes: number | null;
  duration_ms: number | null;
  status: string;
  error_message: string;
  created_date: Date;
  last_modified_date: Date;
}

function toClip(row: ClipRow): TtsAudioClip {
  return {
    id: row.id,
    playId: row.play_id,
    lineId: row.line_id,
    textHash: row.text_hash,
    voice: row.voice,
    bucket: row.bucket,
    audioKey: row.audio_key,
    // postgres.js returns bigint as string
    bytes: row.bytes != null ? Number(row.bytes) : null,
    durationMs: row.duration_ms != null ? Number(row.duration_ms) : null,
    status: row.status as TtsAudioClip["status"],
    errorMessage: row.error_message,
    createdDate: row.created_date,
    lastModifiedDate: row.last_modified_date,
  };
}

const CLIP_COLUMNS = `
  c.id, c.play_id, c.line_id, c.text_hash, c.voice, c.bucket, c.audio_key,
  c.bytes, c.duration_ms, c.status, c.error_message, c.created_date,
  c.last_modified_date
`;

/**
 * sha256 hex of the current saved text of a line — must match the worker's
 * hashlib.sha256(text.encode("utf-8")).hexdigest() (#326).
 */
const CURRENT_HASH = `
  (SELECT encode(sha256(convert_to(lc.text, 'UTF8')), 'hex')
     FROM lines_contents lc
    WHERE lc.script_id = p.script_id
      AND lc.line_id = c.line_id
      AND lc.type = 'saved_version'
      AND lc.version = (SELECT MAX(lc2.version)
                          FROM lines_contents lc2
                         WHERE lc2.script_id = lc.script_id
                           AND lc2.line_id = lc.line_id
                           AND lc2.type = 'saved_version')
  )
`;

export class TtsRepository extends UserRepositoryBase {
  async getPlayIdByUri(uri: string): Promise<Result<number, PlayNotFound>> {
    const [row] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${uri}
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(uri));
    }
    return Result.ok(row.id);
  }

  async getPlayTtsVoice(playId: number): Promise<string> {
    const [row] = await this.sql<{ tts_voice: string }[]>`
      SELECT tts_voice FROM plays WHERE id = ${playId}
    `;
    return row?.tts_voice ?? "default";
  }

  async getTtsPreferences(): Promise<Result<TtsPreferences, UserNotFound>> {
    const [row] = await this.sql<{ tts_preferences: unknown }[]>`
      SELECT tts_preferences FROM users WHERE id = ${this.userId()}
    `;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    const parsed = TtsPreferencesSchema.safeParse(parseJsonb(row.tts_preferences));
    return Result.ok(parsed.success ? parsed.data : {});
  }

  async setTtsPreferences(prefs: TtsPreferences): Promise<Result<TtsPreferences, UserNotFound>> {
    const [row] = await this.sql<{ tts_preferences: unknown }[]>`
      UPDATE users SET tts_preferences = ${JSON.stringify(prefs)}::jsonb
      WHERE id = ${this.userId()} RETURNING tts_preferences
    `;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    const parsed = TtsPreferencesSchema.safeParse(parseJsonb(row.tts_preferences));
    return Result.ok(parsed.success ? parsed.data : {});
  }

  /**
   * Lines of the play's script worth rendering: cue lines only (chartext) with
   * a current saved text — headings and free text (stage directions) are
   * never read aloud in memorization (#326).
   */
  async listPlayLinesForTts(playId: number): Promise<TtsPlayLine[]> {
    return await this.sql<TtsPlayLine[]>`
      SELECT lc.line_id AS "lineId",
             lc.text AS "text",
             l.type AS "lineType",
             COALESCE(lc.characters, '{}') AS "characters"
        FROM lines_contents lc
        JOIN lines l ON l.id = lc.line_id AND l.script_id = lc.script_id
        JOIN plays p ON p.script_id = lc.script_id
       WHERE p.id = ${playId}
         AND lc.type = 'saved_version'
         AND lc.deleted = false
         AND lc.text <> ''
         AND l.type = 'chartext'
         AND lc.version = (SELECT MAX(lc2.version)
                             FROM lines_contents lc2
                            WHERE lc2.script_id = lc.script_id
                              AND lc2.line_id = lc.line_id
                              AND lc2.type = 'saved_version')
       ORDER BY lc.line_id
    `;
  }

  /**
   * the play's headings in script order, for building section announcement
   * texts (heading paths) in the worker render job (#326)
   */
  async listHeadingsForTts(
    playId: number,
  ): Promise<{ lineId: string; text: string; headingLevel: number }[]> {
    return await this.sql<{ lineId: string; text: string; headingLevel: number }[]>`
      SELECT lc.line_id AS "lineId",
             lc.text AS "text",
             lc.heading_level AS "headingLevel"
        FROM lines_contents lc
        JOIN lines l ON l.id = lc.line_id AND l.script_id = lc.script_id
        JOIN plays p ON p.script_id = lc.script_id
        JOIN scripts s ON s.id = lc.script_id
        JOIN unnest(s.lines_order) WITH ORDINALITY AS ord(id, n) ON ord.id = l.id
       WHERE p.id = ${playId}
         AND lc.type = 'saved_version'
         AND lc.deleted = false
         AND lc.text <> ''
         AND l.type = 'heading'
         AND lc.version = (SELECT MAX(lc2.version)
                             FROM lines_contents lc2
                            WHERE lc2.script_id = lc.script_id
                              AND lc2.line_id = lc.line_id
                              AND lc2.type = 'saved_version')
       ORDER BY ord.n
    `;
  }

  /**
   * the newest ready clip for a line, regardless of text hash — used for
   * section announcements, whose clip is keyed by the heading's line id but
   * hashed from the path text (#326)
   */
  async getLatestReadyClipForLine(
    playId: number,
    lineId: string,
    voice: string,
  ): Promise<TtsAudioClip | null> {
    const [row] = await this.sql<ClipRow[]>`
      SELECT ${this.sql.unsafe(CLIP_COLUMNS)}
        FROM tts_audio_clips c
       WHERE c.play_id = ${playId}
         AND c.line_id = ${lineId}
         AND c.voice = ${voice}
         AND c.status = 'ready'
       ORDER BY c.last_modified_date DESC
       LIMIT 1
    `;
    return row ? toClip(row) : null;
  }

  /** progress of the render job for the play's voice: lines with a clip whose
   * hash still matches the current text */
  async progressForPlay(playId: number, voice: string): Promise<TtsProgress> {
    const [total] = await this.sql<{ n: number }[]>`
      SELECT count(*)::int AS n
        FROM lines_contents lc
        JOIN lines l ON l.id = lc.line_id AND l.script_id = lc.script_id
        JOIN plays p ON p.script_id = lc.script_id
       WHERE p.id = ${playId}
         AND lc.type = 'saved_version'
         AND lc.deleted = false
         AND lc.text <> ''
         AND l.type = 'chartext'
         AND lc.version = (SELECT MAX(lc2.version)
                             FROM lines_contents lc2
                            WHERE lc2.script_id = lc.script_id
                              AND lc2.line_id = lc.line_id
                              AND lc2.type = 'saved_version')
    `;
    const [row] = await this.sql<{ ready: number; pending: number; failed: number }[]>`
      SELECT count(*) FILTER (WHERE c.status = 'ready')::int AS ready,
             count(*) FILTER (WHERE c.status = 'pending')::int AS pending,
             count(*) FILTER (WHERE c.status = 'failed')::int AS failed
        FROM tts_audio_clips c
        JOIN plays p ON p.id = c.play_id
       WHERE c.play_id = ${playId}
         AND c.voice = ${voice}
         AND c.text_hash = ${this.sql.unsafe(CURRENT_HASH)}
    `;
    return {
      totalLines: total?.n ?? 0,
      readyLines: row?.ready ?? 0,
      pendingLines: row?.pending ?? 0,
      failedLines: row?.failed ?? 0,
    };
  }

  /** all clip rows for (play, voice) — the worker uses this to skip lines
   * whose text is unchanged */
  async listExistingClips(
    playId: number,
    voice: string,
  ): Promise<{ lineId: string; textHash: string; status: TtsClipStatus }[]> {
    return await this.sql<{ lineId: string; textHash: string; status: TtsClipStatus }[]>`
      SELECT line_id AS "lineId", text_hash AS "textHash", status
        FROM tts_audio_clips
       WHERE play_id = ${playId} AND voice = ${voice}
    `;
  }

  /** the ready clip matching the line's current text, if any */
  async getCurrentClip(
    playId: number,
    lineId: string,
    voice: string,
  ): Promise<TtsAudioClip | null> {
    const rows = await this.sql<ClipRow[]>`
      SELECT ${this.sql.unsafe(CLIP_COLUMNS)}
        FROM tts_audio_clips c
        JOIN plays p ON p.id = c.play_id
       WHERE c.play_id = ${playId}
         AND c.line_id = ${lineId}
         AND c.voice = ${voice}
         AND c.status = 'ready'
         AND c.text_hash = ${this.sql.unsafe(CURRENT_HASH)}
       ORDER BY c.created_date DESC
       LIMIT 1
    `;
    const first = rows.at(0);
    return first ? toClip(first) : null;
  }

  /** insert or update a clip row (worker render job) */
  async upsertClip(input: {
    playId: number;
    lineId: string;
    textHash: string;
    voice: string;
    bucket: string;
    audioKey: string;
    bytes: number | null;
    durationMs: number | null;
    status: string;
    errorMessage: string;
  }): Promise<TtsAudioClip> {
    const rows = await this.sql<ClipRow[]>`
      INSERT INTO tts_audio_clips
        (play_id, line_id, text_hash, voice, bucket, audio_key, bytes,
         duration_ms, status, error_message, last_modified_date)
      VALUES
        (${input.playId}, ${input.lineId}, ${input.textHash}, ${input.voice},
         ${input.bucket}, ${input.audioKey}, ${input.bytes},
         ${input.durationMs}, ${input.status}, ${input.errorMessage}, now())
      ON CONFLICT (line_id, text_hash, voice) DO UPDATE SET
        bucket = EXCLUDED.bucket,
        audio_key = EXCLUDED.audio_key,
        bytes = EXCLUDED.bytes,
        duration_ms = EXCLUDED.duration_ms,
        status = EXCLUDED.status,
        error_message = EXCLUDED.error_message,
        last_modified_date = now()
      RETURNING *
    `;
    const first = rows.at(0);
    if (!first) {
      throw new InternalServerError("tts clip upsert returned no row");
    }
    return toClip(first);
  }
}
