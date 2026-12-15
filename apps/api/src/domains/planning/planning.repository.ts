import { Result } from "@marivo/utils";
import { AppError, InternalServerError } from "../../shared/error.ts";
import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import { PlayNotFound } from "../plays/user-plays.repository.ts";
import type {
  Meeting,
  MeetingParticipant,
  MeetingParticipantStatus,
  MeetingType,
  MeetingWithParticipants,
} from "./planning.models.ts";

export class MeetingNotFound extends AppError {
  constructor(id: string) {
    super("Meeting not found", "NOT_FOUND", { cause: { id } });
  }
}

export class InvalidMeetingTimes extends AppError {
  constructor() {
    super("Meeting end must be after its start", "BAD_REQUEST");
  }
}

export interface MeetingParticipantInput {
  userId: number;
  status: MeetingParticipantStatus;
}

export interface MeetingWriteFields {
  title: string;
  type: MeetingType;
  startTs: Date;
  endTs: Date;
  location: string;
  description: string;
  rrule: string | null;
  scriptLineId: string | null;
}

interface MeetingRow {
  id: string;
  play_id: number;
  title: string;
  type: string;
  start_ts: Date;
  end_ts: Date;
  location: string;
  description: string;
  rrule: string | null;
  script_line_id: string | null;
  created_by: number;
  last_modified_date: Date;
  created_date: Date;
}

const MEETING_COLUMNS = `
  m.id, m.play_id, m.title, m.type, m.start_ts, m.end_ts, m.location,
  m.description, m.rrule, m.script_line_id, m.created_by,
  m.last_modified_date, m.created_date
`;

/** participants of a meeting as a jsonb array (with username for display) */
const PARTICIPANTS_AGG = `
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'meetingId', mp.meeting_id,
             'userId', mp.user_id,
             'username', u.username,
             'status', mp.status
           ) ORDER BY u.username)
    FROM meeting_participants mp
    JOIN users u ON u.id = mp.user_id
    WHERE mp.meeting_id = m.id
  ), '[]'::jsonb)
`;

function toMeeting(row: MeetingRow & { participants: unknown }): MeetingWithParticipants {
  // postgres.js may return jsonb either parsed or as a raw string
  let participants: unknown = row.participants;
  while (typeof participants === "string") participants = JSON.parse(participants);
  const meeting: Meeting = {
    id: row.id,
    playId: row.play_id,
    title: row.title,
    type: row.type as MeetingType,
    startTs: row.start_ts,
    endTs: row.end_ts,
    location: row.location,
    description: row.description,
    rrule: row.rrule,
    scriptLineId: row.script_line_id,
    createdBy: row.created_by,
    lastModifiedDate: row.last_modified_date,
    createdDate: row.created_date,
  };
  return { ...meeting, participants: participants as MeetingParticipant[] };
}

export class PlanningRepository extends UserRepositoryBase {
  async getPlayIdByUri(uri: string): Promise<Result<number, PlayNotFound>> {
    const [row] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${uri}
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(uri));
    }
    return Result.ok(row.id);
  }

  async listMeetings(playId: number): Promise<MeetingWithParticipants[]> {
    const rows = await this.sql<(MeetingRow & { participants: unknown })[]>`
      SELECT ${this.sql.unsafe(MEETING_COLUMNS)}, ${this.sql.unsafe(PARTICIPANTS_AGG)} AS participants
      FROM meetings m
      WHERE m.play_id = ${playId}
      ORDER BY m.start_ts ASC, m.created_date ASC
    `;
    return rows.map(toMeeting);
  }

  async getMeeting(
    playId: number,
    id: string,
  ): Promise<Result<MeetingWithParticipants, MeetingNotFound>> {
    const [row] = await this.sql<(MeetingRow & { participants: unknown })[]>`
      SELECT ${this.sql.unsafe(MEETING_COLUMNS)}, ${this.sql.unsafe(PARTICIPANTS_AGG)} AS participants
      FROM meetings m
      WHERE m.play_id = ${playId} AND m.id = ${id}
    `;
    if (!row) {
      return Result.failure(new MeetingNotFound(id));
    }
    return Result.ok(toMeeting(row));
  }

  async createMeeting(
    playId: number,
    fields: MeetingWriteFields,
    participants: MeetingParticipantInput[],
  ): Promise<MeetingWithParticipants> {
    const [row] = await this.sql<MeetingRow[]>`
      INSERT INTO meetings (play_id, title, type, start_ts, end_ts, location,
                            description, rrule, script_line_id, created_by)
      VALUES (${playId}, ${fields.title}, ${fields.type}, ${fields.startTs}, ${fields.endTs},
              ${fields.location}, ${fields.description}, ${fields.rrule}, ${fields.scriptLineId},
              ${this.userId()})
      RETURNING id, play_id, title, type, start_ts, end_ts, location, description,
                rrule, script_line_id, created_by, last_modified_date, created_date
    `;
    if (!row) {
      throw new InternalServerError("INSERT INTO meetings returned no row");
    }
    await this.replaceParticipants(row.id, participants);
    const meeting = await this.getMeeting(playId, row.id);
    return meeting.dataOrThrow();
  }

  async updateMeeting(
    playId: number,
    id: string,
    fields: MeetingWriteFields,
    participants: MeetingParticipantInput[] | null,
  ): Promise<Result<MeetingWithParticipants, MeetingNotFound>> {
    const existing = await this.sql<MeetingRow[]>`
      SELECT id FROM meetings WHERE play_id = ${playId} AND id = ${id}
    `;
    if (!existing.length) {
      return Result.failure(new MeetingNotFound(id));
    }
    await this.sql`
      UPDATE meetings
      SET title = ${fields.title}, type = ${fields.type}, start_ts = ${fields.startTs},
          end_ts = ${fields.endTs}, location = ${fields.location}, description = ${fields.description},
          rrule = ${fields.rrule}, script_line_id = ${fields.scriptLineId},
          last_modified_date = now()
      WHERE id = ${id} AND play_id = ${playId}
    `;
    if (participants) {
      await this.replaceParticipants(id, participants);
    }
    return this.getMeeting(playId, id);
  }

  async deleteMeeting(playId: number, id: string): Promise<Result<string, MeetingNotFound>> {
    const [row] = await this.sql<{ id: string }[]>`
      DELETE FROM meetings WHERE play_id = ${playId} AND id = ${id}
      RETURNING id
    `;
    if (!row) {
      return Result.failure(new MeetingNotFound(id));
    }
    return Result.ok(row.id);
  }

  /** play participants (owner first) for the meeting participant picker */
  async listParticipants(
    playId: number,
  ): Promise<{ userId: number; username: string; fullName: string; role: string }[]> {
    const rows = await this.sql<
      { user_id: number; username: string; full_name: string; role: string }[]
    >`
      SELECT u.id AS user_id, u.username, u.full_name, 'owner' AS role
      FROM plays p JOIN users u ON u.id = p.owner_id
      WHERE p.id = ${playId}
      UNION ALL
      SELECT u.id AS user_id, u.username, u.full_name, COALESCE(r.name, 'member') AS role
      FROM users_in_plays uip
      JOIN users u ON u.id = uip.user_id
      LEFT JOIN roles r ON r.id = uip.role_id
      WHERE uip.play_id = ${playId}
      ORDER BY role ASC, username ASC
    `;
    return rows.map((r) => ({
      userId: r.user_id,
      username: r.username,
      fullName: r.full_name,
      role: r.role,
    }));
  }

  /** replace all participants of a meeting (inside the caller's transaction) */
  private async replaceParticipants(
    meetingId: string,
    participants: MeetingParticipantInput[],
  ): Promise<void> {
    await this.sql`DELETE FROM meeting_participants WHERE meeting_id = ${meetingId}`;
    for (const p of participants) {
      await this.sql`
        INSERT INTO meeting_participants (meeting_id, user_id, status)
        VALUES (${meetingId}, ${p.userId}, ${p.status})
      `;
    }
  }
}
