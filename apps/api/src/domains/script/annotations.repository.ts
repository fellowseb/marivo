import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import type { TransactionSql } from "postgres";
import type { ScriptAnnotation } from "./annotations.models.ts";

interface AnnotationRow {
  id: string;
  line_id: string;
  start_char: number | null;
  end_char: number | null;
  text: string;
  author_id: number;
  author_name: string;
  created_date: Date;
}

function rowToModel(row: AnnotationRow): ScriptAnnotation {
  return {
    id: row.id,
    lineId: row.line_id,
    startChar: row.start_char,
    endChar: row.end_char,
    text: row.text,
    authorId: row.author_id,
    authorName: row.author_name,
    createdDate: row.created_date,
  };
}

const COLUMNS = `sa.id, sa.line_id, sa.start_char, sa.end_char, sa.text, sa.author_id, u.username AS author_name, sa.created_date`;

export class AnnotationsRepository extends UserRepositoryBase {
  constructor(sql: TransactionSql, userService: UserContextService) {
    super(sql, userService);
  }

  async listByScript(scriptId: number): Promise<ScriptAnnotation[]> {
    const rows = await this.sql<AnnotationRow[]>`
      SELECT ${this.sql.unsafe(COLUMNS)}
      FROM script_annotations sa
      LEFT JOIN users u ON u.id = sa.author_id
      WHERE sa.script_id = ${scriptId}
      ORDER BY sa.created_date ASC, sa.id ASC
    `;
    return rows.map(rowToModel);
  }

  /** the line must exist in this script (composite FK on lines) */
  async lineExists(scriptId: number, lineId: string): Promise<boolean> {
    const rows = await this.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM lines WHERE id = ${lineId} AND script_id = ${scriptId}
    `;
    return (rows[0]?.count ?? 0) > 0;
  }

  /** current saved text of the line, to validate selection offsets */
  async getSavedLineText(scriptId: number, lineId: string): Promise<string | null> {
    const rows = await this.sql<{ text: string }[]>`
      SELECT lc.text
      FROM lines_contents lc
      WHERE lc.script_id = ${scriptId}
        AND lc.line_id = ${lineId}
        AND lc.type = 'saved_version'
      ORDER BY lc.version DESC NULLS LAST
      LIMIT 1
    `;
    return rows[0]?.text ?? null;
  }

  /** delete scoped to the script so an annotation of another play can never be removed */
  async deleteById(scriptId: number, annotationId: string): Promise<boolean> {
    const rows = await this.sql<{ id: string }[]>`
      DELETE FROM script_annotations WHERE id = ${annotationId} AND script_id = ${scriptId}
      RETURNING id
    `;
    return rows.length > 0;
  }

  async create(params: {
    scriptId: number;
    lineId: string;
    startChar: number | null;
    endChar: number | null;
    text: string;
  }): Promise<ScriptAnnotation> {
    const [row] = await this.sql<AnnotationRow[]>`
      WITH ins AS (
        INSERT INTO script_annotations (script_id, line_id, start_char, end_char, text, author_id)
        VALUES (${params.scriptId}, ${params.lineId}, ${params.startChar}, ${params.endChar}, ${params.text}, ${this.userId()})
        RETURNING id, line_id, start_char, end_char, text, author_id, created_date
      )
      SELECT ${this.sql.unsafe(COLUMNS)}
      FROM ins sa
      LEFT JOIN users u ON u.id = sa.author_id
    `;
    if (!row) throw new Error("Unexpected empty row on annotation create");
    return rowToModel(row);
  }
}
