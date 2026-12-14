import { Result } from "@marivo/utils";
import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import { InternalServerError } from "../../shared/error.ts";
import { PlayNotFound } from "../plays/user-plays.repository.ts";
import type { StagingNoteMenuEntry, StagingNotePage } from "./staging-notes.models.ts";
import { slugify } from "./staging-notes.models.ts";

interface StagingNotePageRow {
  id: string;
  play_id: number;
  slug: string;
  title: string;
  icon: string;
  description: string;
  parent_id: string | null;
  position: number;
  archived: boolean;
  content: unknown;
  related_entity_type: string | null;
  related_entity_id: string | null;
  last_modified_date: Date;
  created_date: Date;
}

function toMenuEntry(row: StagingNotePageRow): StagingNoteMenuEntry {
  return {
    id: row.id,
    playId: row.play_id,
    slug: row.slug,
    title: row.title,
    icon: row.icon,
    description: row.description,
    parentId: row.parent_id,
    position: row.position,
    archived: row.archived,
    relatedEntityType: row.related_entity_type,
    relatedEntityId: row.related_entity_id,
    lastModifiedDate: row.last_modified_date,
    createdDate: row.created_date,
  };
}

function parseJsonb(raw: unknown): unknown {
  // postgres.js may return jsonb either parsed or as a (possibly
  // double-encoded) raw string
  while (typeof raw === "string") {
    raw = JSON.parse(raw);
  }
  return raw;
}

function toPage(row: StagingNotePageRow): StagingNotePage {
  return {
    ...toMenuEntry(row),
    content: parseJsonb(row.content) as StagingNotePage["content"],
  };
}

export class StagingNotesRepository extends UserRepositoryBase {
  async getPlayIdByUri(uri: string): Promise<Result<number, PlayNotFound>> {
    const [row] = await this.sql<{ id: number }[]>`
      SELECT id FROM plays WHERE uri = ${uri}
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(uri));
    }
    return Result.ok(row.id);
  }

  /** All menu entries of a play, ordered as a tree (parent_id, position). */
  async listPages(playId: number): Promise<StagingNoteMenuEntry[]> {
    const rows = await this.sql<StagingNotePageRow[]>`
      SELECT id, play_id, slug, title, icon, description, parent_id, position,
             archived, content, related_entity_type, related_entity_id,
             last_modified_date, created_date
      FROM staging_notes_pages
      WHERE play_id = ${playId}
      ORDER BY parent_id NULLS FIRST, position ASC, created_date ASC
    `;
    return rows.map(toMenuEntry);
  }

  async getPageBySlug(
    playId: number,
    slug: string,
  ): Promise<Result<StagingNotePage, PlayNotFound>> {
    const [row] = await this.sql<StagingNotePageRow[]>`
      SELECT id, play_id, slug, title, icon, description, parent_id, position,
             archived, content, related_entity_type, related_entity_id,
             last_modified_date, created_date
      FROM staging_notes_pages
      WHERE play_id = ${playId} AND slug = ${slug}
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(slug));
    }
    return Result.ok(toPage(row));
  }

  async getPageById(playId: number, id: string): Promise<Result<StagingNotePage, PlayNotFound>> {
    const [row] = await this.sql<StagingNotePageRow[]>`
      SELECT id, play_id, slug, title, icon, description, parent_id, position,
             archived, content, related_entity_type, related_entity_id,
             last_modified_date, created_date
      FROM staging_notes_pages
      WHERE play_id = ${playId} AND id = ${id}
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(id));
    }
    return Result.ok(toPage(row));
  }

  /** Number of descendants (for the cascade-delete warning). */
  async countDescendants(pageId: string): Promise<number> {
    const [row] = await this.sql<{ count: string }[]>`
      WITH RECURSIVE descendants AS (
        SELECT id FROM staging_notes_pages WHERE parent_id = ${pageId}
        UNION ALL
        SELECT p.id FROM staging_notes_pages p
        INNER JOIN descendants d ON p.parent_id = d.id
      )
      SELECT count(*)::text AS count FROM descendants
    `;
    return Number(row?.count ?? 0);
  }

  /** Unique slug per play: append -2, -3… until free. */
  async uniqueSlug(playId: number, title: string): Promise<string> {
    const base = slugify(title);
    const taken = new Set(
      (
        await this.sql<{ slug: string }[]>`
          SELECT slug FROM staging_notes_pages WHERE play_id = ${playId}
        `
      ).map((r) => r.slug),
    );
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }

  async createPage(params: {
    playId: number;
    title: string;
    slug?: string | undefined;
    icon?: string | undefined;
    description?: string | undefined;
    parentId?: string | null | undefined;
    archived?: boolean | undefined;
    relatedEntityType?: string | null | undefined;
    relatedEntityId?: string | null | undefined;
    content?: unknown;
  }): Promise<StagingNotePage> {
    const slug = params.slug ?? (await this.uniqueSlug(params.playId, params.title));
    const position =
      (
        await this.sql<{ max: number | null }[]>`
          SELECT max(position) AS max FROM staging_notes_pages
          WHERE play_id = ${params.playId} AND parent_id IS NOT DISTINCT FROM ${params.parentId ?? null}
        `
      )[0]?.max ?? -1;
    const [row] = await this.sql<StagingNotePageRow[]>`
      INSERT INTO staging_notes_pages (
        play_id, slug, title, icon, description, parent_id, position,
        archived, related_entity_type, related_entity_id, content
      ) VALUES (
        ${params.playId},
        ${slug},
        ${params.title},
        ${params.icon ?? "script"},
        ${params.description ?? ""},
        ${params.parentId ?? null},
        ${position + 1},
        ${params.archived ?? false},
        ${params.relatedEntityType ?? null},
        ${params.relatedEntityId ?? null},
        ${this.sql.json((params.content ?? { time: 0, version: "2.28.2", blocks: [] }) as object)}
      ) RETURNING id, play_id, slug, title, icon, description, parent_id, position,
                  archived, content, related_entity_type, related_entity_id,
                  last_modified_date, created_date
    `;
    if (!row) throw new InternalServerError("Unexpected empty row on createPage");
    return toPage(row);
  }

  /** Autosave: replace the Editor.js document of a page. */
  async savePageContent(params: {
    playId: number;
    pageId: string;
    content: unknown;
  }): Promise<Result<Date, PlayNotFound>> {
    const [row] = await this.sql<{ last_modified_date: Date }[]>`
      UPDATE staging_notes_pages
      SET content = ${this.sql.json(params.content as object)},
          last_modified_date = now()
      WHERE play_id = ${params.playId} AND id = ${params.pageId}
      RETURNING last_modified_date
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(params.pageId));
    }
    return Result.ok(row.last_modified_date);
  }

  /** Admin metadata edit: title/slug/icon/description/parent/position/archived.
   * Read-modify-write so unset patch fields keep their current value. */
  async updatePage(
    playId: number,
    pageId: string,
    patch: {
      title?: string | undefined;
      slug?: string | undefined;
      icon?: string | undefined;
      description?: string | undefined;
      parentId?: string | null | undefined;
      position?: number | undefined;
      archived?: boolean | undefined;
      relatedEntityType?: string | null | undefined;
      relatedEntityId?: string | null | undefined;
    },
  ): Promise<Result<StagingNoteMenuEntry, PlayNotFound>> {
    const current = await this.getPageById(playId, pageId);
    if (current.isFailure()) {
      return Result.failure(current.errorOrThrow());
    }
    const prev = current.dataOrThrow();
    const [row] = await this.sql<StagingNotePageRow[]>`
      UPDATE staging_notes_pages SET
        title = ${patch.title ?? prev.title},
        slug = ${patch.slug ?? prev.slug},
        icon = ${patch.icon ?? prev.icon},
        description = ${patch.description ?? prev.description},
        parent_id = ${patch.parentId === undefined ? prev.parentId : patch.parentId},
        position = ${patch.position ?? prev.position},
        archived = ${patch.archived ?? prev.archived},
        related_entity_type = ${patch.relatedEntityType === undefined ? prev.relatedEntityType : patch.relatedEntityType},
        related_entity_id = ${patch.relatedEntityId === undefined ? prev.relatedEntityId : patch.relatedEntityId},
        last_modified_date = now()
      WHERE play_id = ${playId} AND id = ${pageId}
      RETURNING id, play_id, slug, title, icon, description, parent_id, position,
                archived, content, related_entity_type, related_entity_id,
                last_modified_date, created_date
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(pageId));
    }
    return Result.ok(toMenuEntry(row));
  }

  /** Hard delete; descendants cascade via FK. Returns the deleted page id. */
  async deletePage(playId: number, pageId: string): Promise<Result<undefined, PlayNotFound>> {
    const [row] = await this.sql<{ id: string }[]>`
      DELETE FROM staging_notes_pages
      WHERE play_id = ${playId} AND id = ${pageId}
      RETURNING id
    `;
    if (!row) {
      return Result.failure(new PlayNotFound(pageId));
    }
    return Result.ok(undefined);
  }
}
