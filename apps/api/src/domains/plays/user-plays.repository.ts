import z from "zod";
import {
  ASSIGNABLE_PLAY_ROLES,
  isPlayRole,
  playRolePermissions,
  PLAY_ROLE_PERMISSIONS,
} from "@marivo/utils";
import { Result } from "@marivo/utils";
import { Record } from "../../shared/record.ts";
import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import type { UserPlay } from "./plays.models.ts";
import { AppError, InternalServerError } from "../../shared/error.ts";

interface GetAllPlaysRecordValues {
  id: number;
  title: string;
  uri: string;
  created_date: Date;
  user_role: "owner" | "participant";
  owner_username: string;
  owner_full_name: string;
  last_modified_date: Date;
}

export class GetAllPlaysRecord extends Record<GetAllPlaysRecordValues> {
  toModel(): UserPlay {
    return {
      id: this.get("id"),
      uri: this.get("uri"),
      title: this.get("title"),
      createdDate: this.get("created_date"),
      isOwner: this.get("user_role") === "owner",
      ownerFullName: this.get("owner_full_name"),
      ownerUsername: this.get("owner_username"),
      lastModifiedDate: this.get("last_modified_date"),
    };
  }
}

interface PlayDetailsRecordValues {
  id: number;
  title: string;
  uri: string;
  created_date: Date;
  user_role: "owner" | "participant";
  owner_username: string;
  owner_full_name: string;
  last_modified_date: Date;
  role_name: string | null;
  permissions: string | null;
}

interface PlayParticipantsRecordValues {
  username: string;
  full_name: string;
  role_name: string | null;
  permissions: string | null;
}

/**
 * !!! CAUTION !!!
 * Do not add any non-optional entries.
 */
export const PERMISSIONS_SCHEMA = z.looseObject({
  scriptRead: z.boolean(),
  scriptWriteSharedDrafts: z.boolean(),
  scriptWrite: z.boolean(),
  stagingNotesRead: z.boolean(),
  stagingNotesWrite: z.boolean(),
  stagingNotesAdmin: z.boolean(),
  annotationsRead: z.boolean(),
  annotationsWrite: z.boolean(),
  annotationsDelete: z.boolean(),
  blockingRead: z.boolean(),
  blockingWrite: z.boolean(),
  memorizeRead: z.boolean(),
  planningRead: z.boolean(),
  planningWrite: z.boolean(),
  settingsRead: z.boolean(),
  settingsWrite: z.boolean(),
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const PERMISSIONS_SCHEMA_STRICT = PERMISSIONS_SCHEMA.strict();

type UserPermissions = z.infer<typeof PERMISSIONS_SCHEMA_STRICT>;

const PERMISSIONS_DEFAULTS = {
  scriptRead: true,
  scriptWriteSharedDrafts: false,
  scriptWrite: false,
  stagingNotesRead: false,
  stagingNotesWrite: false,
  stagingNotesAdmin: false,
  annotationsRead: false,
  annotationsWrite: false,
  annotationsDelete: false,
  blockingRead: false,
  blockingWrite: false,
  memorizeRead: false,
  planningRead: false,
  planningWrite: false,
  settingsRead: false,
  settingsWrite: false,
} satisfies UserPermissions;

interface PlayDetails {
  details: UserPlay;
  permissions: UserPermissions;
}

/**
 * Resolve a participant's permissions: standard roles come from the hardcoded
 * role => permissions matrix; custom roles fall back to the jsonb stored on
 * the role row; participants without a role get the defaults.
 */
function resolveParticipantPermissions(
  roleName: string | null,
  dbPermissions: string | null,
): UserPermissions {
  if (roleName && isPlayRole(roleName)) {
    return { ...playRolePermissions(roleName) };
  }
  if (dbPermissions) {
    // partial: stored custom-role jsonb may predate newer permission keys;
    // missing keys fall back to PERMISSIONS_DEFAULTS below
    const result = PERMISSIONS_SCHEMA.partial().safeParse(dbPermissions);
    if (!result.success) {
      throw new InternalServerError("Invalid permissions object in database");
    }
    return Object.keys(PERMISSIONS_DEFAULTS).reduce(
      (acc, key) => ({
        ...acc,
        // stored custom-role jsonb may predate newer permissions: fall back to the default
        [key]: result.data[key] ?? PERMISSIONS_DEFAULTS[key as keyof typeof PERMISSIONS_DEFAULTS],
      }),
      {} as UserPermissions,
    );
  }
  return { ...PERMISSIONS_DEFAULTS };
}

interface PlayParticipants {
  participants: {
    [username: string]: { fullName: string; role: string | null; permissions: UserPermissions };
  };
}

export class PlayDetailsRecord extends Record<PlayDetailsRecordValues> {
  toModel(): PlayDetails {
    const isOwner = this.get("user_role") === "owner";
    let permissionsResolved: UserPermissions = PERMISSIONS_DEFAULTS;
    if (isOwner) {
      permissionsResolved = Object.keys(PERMISSIONS_DEFAULTS).reduce(
        (acc, key) => ({
          ...acc,
          [key]: true,
        }),
        {} as UserPermissions,
      );
    } else {
      permissionsResolved = resolveParticipantPermissions(
        this.get("role_name"),
        this.get("permissions"),
      );
    }
    return {
      details: {
        id: this.get("id"),
        uri: this.get("uri"),
        title: this.get("title"),
        createdDate: this.get("created_date"),
        isOwner,
        ownerFullName: this.get("owner_full_name"),
        ownerUsername: this.get("owner_username"),
        lastModifiedDate: this.get("last_modified_date"),
      },
      permissions: {
        ...PERMISSIONS_DEFAULTS,
        ...permissionsResolved,
      },
    };
  }
}

export class PlayParticipantsRecord {
  constructor(records: PlayParticipantsRecordValues[]) {
    this.records = records;
  }
  toModel(): PlayParticipants {
    return this.records.reduce(
      (acc, { username, full_name, role_name, permissions }) => {
        return {
          participants: {
            ...acc.participants,
            [username]: {
              fullName: full_name,
              role: role_name,
              permissions: resolveParticipantPermissions(role_name, permissions),
            },
          },
        };
      },
      { participants: {} } as PlayParticipants,
    );
  }
  private records: PlayParticipantsRecordValues[];
}

const DEFAULT_COMEDIAN_ROLE_NAME = "Comedian";
const DEFAULT_COMEDIAN_PERMISSIONS = {
  scriptRead: true,
  scriptWriteSharedDrafts: true,
  scriptWrite: true,
  stagingNotesRead: true,
  stagingNotesWrite: true,
  blockingRead: true,
  blockingWrite: true,
  memorizeRead: true,
  planningRead: true,
  planningWrite: true,
  settingsRead: false,
  settingsWrite: false,
};

export class PlayNotFound extends AppError {
  constructor(uri: string) {
    super("Play not found", "NOT_FOUND", {
      cause: {
        uri,
      },
    });
  }
}

export class PlayAccessForbidden extends AppError {
  constructor() {
    super("Forbidden: missing permission on this play", "FORBIDDEN");
  }
}

export class ParticipantNotFound extends AppError {
  constructor(username: string) {
    super("Participant not found in this play", "NOT_FOUND", {
      cause: { username },
    });
  }
}

export class RoleNotFound extends AppError {
  constructor(role: string) {
    super("Role not found for this play", "NOT_FOUND", {
      cause: { role },
    });
  }
}

export class RoleAlreadyExists extends AppError {
  constructor(name: string) {
    super("A role with this name already exists for this play", "BAD_REQUEST", {
      cause: { name },
    });
  }
}

export class UserPlaysRepository extends UserRepositoryBase {
  /**
   * Retrieves all plays for a given user:
   * - the plays they own
   * - the plays on which they participate
   */
  async getAllPlays(): Promise<UserPlay[]> {
    return (
      await this.sql<GetAllPlaysRecordValues[]>`
        SELECT 
          id, 
          title,
          uri,
          created_date,
          user_role,
          owner_full_name,
          owner_username,
          last_modified_date
        FROM user_plays_view
        WHERE user_id = ${this.userId()};
    `
    ).map((record) => new GetAllPlaysRecord(record).toModel());
  }

  /**
   * Current user joins a play (after accepting an invite).
   */
  async joinPlay(params: { playId: number; roleId: number | null }) {
    await this.sql<GetAllPlaysRecordValues[]>`
      INSERT INTO users_in_plays (
          user_id,
          play_id,
          joined_date,
          role_id
      ) VALUES (
          ${this.userId()},
          ${params.playId},
          now(),
          ${params.roleId} 
      );
    `;
  }

  /**
   * Current user creates a play project.
   */
  async createPlay(params: { title: string; uri: string; scriptId: number }): Promise<number> {
    const [playRow] = await this.sql<{ id: number }[]>`
      INSERT INTO plays (
        uri,
        title,
        created_date,
        creator_id,
        owner_id,
        last_modified_date,
        script_id
      ) VALUES (
        ${params.uri},
        ${params.title},
        now(),
        ${this.userId()},
        ${this.userId()},
        now(),
        ${params.scriptId}
      ) RETURNING id;
    `;
    if (playRow === undefined) {
      throw new InternalServerError("Unexpected empty row on createPlay");
    }
    const { id: createdPlayId } = playRow;
    await this.sql`
      INSERT INTO roles (
        name,
        play_id,
        permissions
      ) VALUES (
        ${DEFAULT_COMEDIAN_ROLE_NAME},
        ${createdPlayId},
        ${this.sql.json(DEFAULT_COMEDIAN_PERMISSIONS)}::jsonb
      );
    `;
    // Seed the standard assignable roles with their permission matrix, so
    // participants can be assigned any of them by name.
    for (const role of ASSIGNABLE_PLAY_ROLES) {
      await this.sql`
        INSERT INTO roles (
          name,
          play_id,
          permissions
        ) VALUES (
          ${role},
          ${createdPlayId},
          ${this.sql.json(PLAY_ROLE_PERMISSIONS[role])}::jsonb
        );
      `;
    }
    return createdPlayId;
  }

  async getPlayDetails(params: {
    uri: string;
  }): Promise<Result<PlayDetails & PlayParticipants, RecordNotFound>> {
    const results = await this.sql<PlayDetailsRecordValues[]>`
      SELECT
        up.id, 
        up.title,
        up.uri,
        up.created_date,
        up.user_role,
        up.owner_full_name,
        up.owner_username,
        up.last_modified_date,
        r.name AS role_name,
        r.permissions
      FROM user_plays_view up
        LEFT JOIN roles r ON r.id = up.role_id
      WHERE up.user_id = ${this.userId()} AND up.uri = ${params.uri};
    `;
    const firstResult = results[0];
    if (!firstResult) {
      return Result.failure(new RecordNotFound());
    }
    const participantsResults = await this.sql<PlayParticipantsRecordValues[]>`
      SELECT
        u.username,
        u.full_name,
        r.name AS role_name,
        r.permissions
      FROM users_in_plays uip
        JOIN users u ON u.id = uip.user_id
        LEFT JOIN roles r ON r.id = uip.role_id
      WHERE uip.play_id = ${firstResult.id};
    `;
    return Result.ok({
      ...new PlayDetailsRecord(firstResult).toModel(),
      ...new PlayParticipantsRecord(participantsResults).toModel(),
    });
  }

  async checkPlayAccess(params: { uri: string }): Promise<Result<undefined, PlayNotFound>> {
    const res = await this.sql<
      {
        id: number;
        user_role: "owner" | "participant";
      }[]
    >`
        SELECT
          id,
          user_role
        FROM user_plays_view
        WHERE user_id = ${this.userId()} AND uri = ${params.uri};
      `;
    if (!res || res.length !== 1) {
      return Result.failure(new PlayNotFound(params.uri));
    }
    return Result.ok(undefined);
  }

  /**
   * Whether the current user is the play owner or has the given permission
   * on the play (resolved through their assigned role).
   */
  async checkPlayPermission(params: {
    uri: string;
    permission: keyof UserPermissions;
  }): Promise<Result<undefined, PlayNotFound | PlayAccessForbidden>> {
    const access = await this.checkPlayAccess({ uri: params.uri });
    if (access.isFailure()) {
      return Result.failure(access.errorOrThrow());
    }
    const details = await this.getPlayDetails({ uri: params.uri });
    if (details.isFailure()) {
      return Result.failure(new PlayNotFound(params.uri));
    }
    const { details: playDetails, permissions } = details.dataOrThrow();
    if (playDetails.isOwner || permissions[params.permission]) {
      return Result.ok(undefined);
    }
    return Result.failure(new PlayAccessForbidden());
  }

  /**
   * Assign a standard role to a participant of the play, by username.
   * The role row must exist for the play (seeded at play creation).
   */
  async setParticipantRole(params: {
    playUri: string;
    username: string;
    role: string;
  }): Promise<Result<undefined, PlayNotFound | ParticipantNotFound | RoleNotFound>> {
    const [playRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${params.playUri}
    `;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.playUri));
    }
    const [roleRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = ${params.role}
    `;
    if (!roleRow) {
      return Result.failure(new RoleNotFound(params.role));
    }
    const [userRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM users WHERE username = ${params.username}
    `;
    if (!userRow) {
      return Result.failure(new ParticipantNotFound(params.username));
    }
    const [updated] = await this.sql<{ user_id: number }[]>`
      UPDATE users_in_plays
      SET role_id = ${roleRow.id}
      WHERE play_id = ${playRow.id} AND user_id = ${userRow.id}
      RETURNING user_id
    `;
    if (!updated) {
      return Result.failure(new ParticipantNotFound(params.username));
    }
    return Result.ok(undefined);
  }

  /** All roles defined for a play (owner is virtual, not stored). */
  async getPlayRoles(params: {
    playUri: string;
  }): Promise<Result<{ id: number; name: string; permissions: UserPermissions }[], PlayNotFound>> {
    const [playRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${params.playUri}
    `;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.playUri));
    }
    const rows = await this.sql<{ id: number; name: string; permissions: string | null }[]>`
      SELECT id, name, permissions FROM roles WHERE play_id = ${playRow.id} ORDER BY id
    `;
    return Result.ok(
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        permissions: resolveParticipantPermissions(row.name, row.permissions),
      })),
    );
  }

  /** Create a new role for the play with default (mostly denied) permissions. */
  async addRole(params: {
    playUri: string;
    name: string;
  }): Promise<Result<{ id: number; name: string }, PlayNotFound | RoleAlreadyExists>> {
    const [playRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${params.playUri}
    `;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.playUri));
    }
    const [existing] = await this.sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = ${params.name}
    `;
    if (existing) {
      return Result.failure(new RoleAlreadyExists(params.name));
    }
    const [newRole] = await this.sql<{ id: number; name: string }[]>`
      INSERT INTO roles (name, play_id, permissions)
      VALUES (${params.name}, ${playRow.id}, ${this.sql.json({ ...PERMISSIONS_DEFAULTS })}::jsonb)
      RETURNING id, name
    `;
    if (!newRole) {
      throw new InternalServerError("Unexpected empty row on role insert");
    }
    return Result.ok(newRole);
  }

  /**
   * Delete a role. Participants holding it fall back to no role (default
   * permissions). The builtin owner role is not stored and cannot be removed.
   */
  async removeRole(params: {
    playUri: string;
    roleName: string;
  }): Promise<Result<undefined, PlayNotFound | RoleNotFound>> {
    const [playRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${params.playUri}
    `;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.playUri));
    }
    const [roleRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = ${params.roleName}
    `;
    if (!roleRow) {
      return Result.failure(new RoleNotFound(params.roleName));
    }
    await this.sql`
      UPDATE users_in_plays SET role_id = NULL
      WHERE play_id = ${playRow.id} AND role_id = ${roleRow.id}
    `;
    await this.sql`DELETE FROM roles WHERE id = ${roleRow.id}`;
    return Result.ok(undefined);
  }

  /** Overwrite a role's permission set (owner is virtual and cannot be edited). */
  async updateRolePermissions(params: {
    playUri: string;
    roleName: string;
    permissions: UserPermissions;
  }): Promise<Result<undefined, PlayNotFound | RoleNotFound>> {
    const [playRow] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${params.playUri}
    `;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.playUri));
    }
    const [updated] = await this.sql<{ id: number }[]>`
      UPDATE roles
      SET permissions = ${this.sql.json(params.permissions)}::jsonb
      WHERE play_id = ${playRow.id} AND name = ${params.roleName}
      RETURNING id
    `;
    if (!updated) {
      return Result.failure(new RoleNotFound(params.roleName));
    }
    return Result.ok(undefined);
  }

  async getScriptId(params: { uri: string }): Promise<Result<number, PlayNotFound>> {
    const [playRow] = await this.sql<{ script_id: number }[]>`
        SELECT script_id
        FROM plays
        WHERE uri = ${params.uri}`;
    if (!playRow) {
      return Result.failure(new PlayNotFound(params.uri));
    }
    return Result.ok(playRow.script_id);
  }

  /**
   * Resolve a play's script id after enforcing a play-scoped permission
   * (owner bypasses). Use this for all script reads/writes on plays.
   */
  async getScriptIdForPermission(params: {
    uri: string;
    permission: keyof UserPermissions;
  }): Promise<Result<number, PlayNotFound | PlayAccessForbidden>> {
    const permission = await this.checkPlayPermission({
      uri: params.uri,
      permission: params.permission,
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    return this.getScriptId({ uri: params.uri });
  }

  async deletePlay(params: { uri: string }): Promise<Result<undefined, PlayNotFound>> {
    const result = await this.checkPlayAccess({ uri: params.uri });
    if (result.isFailure()) {
      return result as Result<undefined, PlayNotFound>;
    }
    const [playRow] = await this.sql<{ user_role: "owner" | "participant" }[]>`
        SELECT user_role
        FROM user_plays_view
        WHERE user_id = ${this.userId()} AND uri = ${params.uri};
    `;
    if (!playRow || playRow.user_role !== "owner") {
      return Result.failure(new PlayNotFound(params.uri));
    }
    const [playIdRow] = await this.sql<{ id: number; script_id: number }[]>`
        SELECT id, script_id
        FROM plays
        WHERE uri = ${params.uri};
    `;
    if (!playIdRow) {
      return Result.failure(new PlayNotFound(params.uri));
    }
    const playId = playIdRow.id;
    const scriptId = playIdRow.script_id;
    await this.sql`
      DELETE FROM users_in_plays WHERE play_id = ${playId};
    `;
    await this.sql`
      DELETE FROM roles WHERE play_id = ${playId};
    `;
    await this.sql`
      DELETE FROM plays WHERE id = ${playId};
    `;
    await this.sql`
      DELETE FROM scripts WHERE id = ${scriptId};
    `;
    return Result.ok(undefined);
  }
}

export class RecordNotFound extends Error {
  public constructor() {
    super("Database record not found");
  }
}
