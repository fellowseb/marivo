import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Sql } from "postgres";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { ScriptImportsRepository } from "./script-imports.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";

/**
 * Integration tests (real Postgres via testcontainers) for the import
 * status transitions that must not get stuck (#255): marking an import as
 * failed stores the actual error message, and worker-reported progress is
 * persisted and read back.
 */
describe("script imports failure & progress (integration with real Postgres)", () => {
  let sql: Sql;
  let userId: number;
  const importId = "10000000-0000-4000-8000-0000000000cc";

  function userContext(id: number): UserContextService {
    return { get: () => ({ userId: id }) } as unknown as UserContextService;
  }

  beforeAll(async () => {
    sql = await setupTestDatabase();
    const [user] = await sql<{ id: number }[]>`
      INSERT INTO users (clerk_id, username, full_name, primary_email)
      VALUES ('it_status_clerk', 'itstatus', 'IT Status', 'itstatus@example.com')
      RETURNING id
    `;
    userId = user.id;
    await sql`
      INSERT INTO script_imports (id, status, files, user_id)
      VALUES (${importId}, 'processing_files', '{}'::jsonb, ${userId})
    `;
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it("setScriptImportFailure stores the error message (not a boolean) and progress 100", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);

    await repo.setScriptImportFailure({ importId, error: "LLM request failed badly" });

    const status = await repo.getScriptImportStatus(importId);
    expect(status.isOk()).toBe(true);
    const imp = status.dataOrThrow();
    expect(imp.status).toBe("error");
    if (imp.status === "error") {
      // regression: this used to store the string "true" (boolean coerced by PG)
      expect(imp.error).toBe("LLM request failed badly");
      expect(imp.progress).toBe(100);
    }
  });

  it("setScriptImportProgress persists and is returned by reads", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);

    const progressResult = await repo.setScriptImportProgress({ importId, progress: 42 });
    expect(progressResult.isOk()).toBe(true);

    const status = await repo.getScriptImportStatus(importId);
    expect(status.isOk()).toBe(true);
    const imp = status.dataOrThrow();
    if (imp.status !== "reviewing") {
      expect(imp.progress).toBe(42);
    }

    const all = await repo.getScriptImports();
    const found = all.find((i) => i.id === importId);
    expect(found).toBeTruthy();
    if (found && found.status !== "reviewing") {
      expect(found.progress).toBe(42);
    }
  });

  it("setScriptImportProgress fails for an unknown import", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);

    const result = await repo.setScriptImportProgress({
      importId: "10000000-0000-4000-8000-0000000000ff",
      progress: 10,
    });
    expect(result.isFailure()).toBe(true);
  });
});
