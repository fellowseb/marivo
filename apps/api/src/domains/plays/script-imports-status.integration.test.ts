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

  it("setScriptImportFailure stores the error message (not a boolean) and keeps progress", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);

    await repo.setScriptImportProgress({ importId, progress: 37 });
    await repo.setScriptImportFailure({ importId, error: "LLM request failed badly" });

    const status = await repo.getScriptImportStatus(importId);
    expect(status.isOk()).toBe(true);
    const imp = status.dataOrThrow();
    expect(imp.status).toBe("error");
    if (imp.status === "error") {
      // regression: this used to store the string "true" (boolean coerced by PG)
      expect(imp.error).toBe("LLM request failed badly");
      // progress is kept as "where it stopped" so a retry can resume (#262)
      expect(imp.progress).toBe(37);
    }
  });

  it("setScriptImportProgress persists and is returned by reads", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);
    // dedicated row: test 1 leaves the shared row in error state
    const progressId = "10000000-0000-4000-8000-0000000000dd";
    await sql`
      INSERT INTO script_imports (id, status, files, user_id)
      VALUES (${progressId}, 'processing_files', '{}'::jsonb, ${userId})
      ON CONFLICT (id) DO NOTHING
    `;

    const progressResult = await repo.setScriptImportProgress({
      importId: progressId,
      progress: 42,
    });
    expect(progressResult.isOk()).toBe(true);

    const status = await repo.getScriptImportStatus(progressId);
    expect(status.isOk()).toBe(true);
    const imp = status.dataOrThrow();
    if (imp.status !== "reviewing") {
      expect(imp.progress).toBe(42);
    }

    const all = await repo.getScriptImports();
    const found = all.find((i) => i.id === progressId);
    expect(found).toBeTruthy();
    if (found && found.status !== "reviewing") {
      expect(found.progress).toBe(42);
    }
  });

  it("resetImportForRetry only transitions error rows, keeps progress, clears the error", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);
    // dedicated row: other tests in this file mutate the shared one
    const retryableId = "10000000-0000-4000-8000-0000000000d0";
    await sql`
      INSERT INTO script_imports (id, status, files, user_id)
      VALUES (${retryableId}, 'processing_files', '{}'::jsonb, ${userId})
    `;

    // not retryable while processing
    const notRetryable = await repo.resetImportForRetry({ importId: retryableId });
    expect(notRetryable.isFailure()).toBe(true);

    // fail it first, with a progress value
    await repo.setScriptImportProgress({ importId: retryableId, progress: 63 });
    await repo.setScriptImportFailure({
      importId: retryableId,
      error: "Processing timed out after 600s",
    });

    const reset = await repo.resetImportForRetry({ importId: retryableId });
    expect(reset.isOk()).toBe(true);

    const status = await repo.getScriptImportStatus(retryableId);
    const imp = status.dataOrThrow();
    expect(imp.status).toBe("processing_files");
    if (imp.status !== "reviewing") {
      expect(imp.error).toBeNull();
      expect(imp.progress).toBe(63); // kept: the worker resumes from here
    }

    // unknown import -> not found
    const missing = await repo.resetImportForRetry({
      importId: "10000000-0000-4000-8000-0000000000ff",
    });
    expect(missing.isFailure()).toBe(true);
  });

  it("orphaned reports are no-ops once the import left processing_files (#264)", async () => {
    const ctx = userContext(userId);
    const repo = new ScriptImportsRepository(sql, ctx);
    const orphanId = "10000000-0000-4000-8000-0000000000ee";
    await sql`
      INSERT INTO script_imports (id, status, files, user_id)
      VALUES (${orphanId}, 'processing_files', '{}'::jsonb, ${userId})
    `;
    // fail it (as the final-attempt reporter would)
    await repo.setScriptImportFailure({ importId: orphanId, error: "first failure" });

    // late progress from an orphaned thread: rejected (row no longer processing)
    const lateProgress = await repo.setScriptImportProgress({ importId: orphanId, progress: 99 });
    expect(lateProgress.isFailure()).toBe(true);

    // late failure report does not overwrite the first error
    await repo.setScriptImportFailure({ importId: orphanId, error: "second failure" });
    let status = (await repo.getScriptImportStatus(orphanId)).dataOrThrow();
    if (status.status !== "reviewing") {
      expect(status.error).toBe("first failure");
    }

    // late success (orphaned thread finishing after a timeout) must not
    // resurrect the import to reviewing
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters) VALUES ('00000000000000000000000000000000', '{}'::jsonb) RETURNING id
    `;
    await repo.setScriptImportSuccess({
      importId: orphanId,
      scriptId: script.id,
      metadata: {
        title: "Orphan",
        author: "Ghost",
        language: undefined,
        numberOfRoles: 0,
        numberOfMaleRoles: 0,
        numberOfFemaleRoles: 0,
        genre: undefined,
        period: undefined,
        suggestions: {},
        characters: [],
      },
    });
    status = (await repo.getScriptImportStatus(orphanId)).dataOrThrow();
    expect(status.status).toBe("error");
    if (status.status !== "reviewing") {
      expect(status.error).toBe("first failure");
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
