import { describe, it, expect, vi, beforeEach } from "vitest";
import { Result } from "@marivo/utils";
import {
  RetryScriptImportUseCase,
  RetryScriptImportUseCaseOutputSchema,
} from "./retry-script-import.use-case.ts";
import {
  ScriptImportNotFound,
  ScriptImportNotRetryable,
  type ScriptImportsRepository,
} from "./script-imports.repository.ts";
import type { MessageBroker } from "../../infra/message-broker.ts";
import type { UserContextService } from "../../shared/use-case.ts";

const IMPORT_ID = "550e8400-e29b-41d4-a716-446655440000";

function mockUserService(role?: "admin" | "collection-maintainer"): UserContextService {
  return { get: () => ({ userId: 1, role }) } as unknown as UserContextService;
}

describe("RetryScriptImportUseCase", () => {
  let scriptImportsRepository: vi.Mocked<ScriptImportsRepository>;
  let broker: vi.Mocked<MessageBroker>;

  beforeEach(() => {
    scriptImportsRepository = {
      resetImportForRetry: vi.fn().mockResolvedValue(Result.ok(undefined)),
      getScriptImportFilesForProcessing: vi
        .fn()
        .mockResolvedValue(
          Result.ok({
            files: { "f-1": { type: "file", name: "a.txt", size: 10, status: "ready" } },
          }),
        ),
    } as unknown as vi.Mocked<ScriptImportsRepository>;
    broker = {
      publish: vi.fn().mockResolvedValue(undefined),
    } as unknown as vi.Mocked<MessageBroker>;
  });

  it("admin: resets the import and republishes the job with its files", async () => {
    const useCase = new RetryScriptImportUseCase(
      mockUserService("admin"),
      scriptImportsRepository,
      broker,
    );

    const result = await useCase.execute({ importId: IMPORT_ID });

    expect(result.isOk()).toBe(true);
    const parsed = RetryScriptImportUseCaseOutputSchema.safeParse(result.dataOrThrow());
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({ importId: IMPORT_ID });
    expect(scriptImportsRepository.resetImportForRetry).toHaveBeenCalledWith({
      importId: IMPORT_ID,
    });
    expect(broker.publish).toHaveBeenCalledWith("process-script-text-files", {
      importId: IMPORT_ID,
      files: ["f-1"],
    });
  });

  it("non-admin (no role): FORBIDDEN and nothing is republished", async () => {
    const useCase = new RetryScriptImportUseCase(
      mockUserService(undefined),
      scriptImportsRepository,
      broker,
    );

    const result = await useCase.execute({ importId: IMPORT_ID });

    expect(result.isFailure()).toBe(true);
    expect(result.errorOrThrow().code).toBe("FORBIDDEN");
    expect(broker.publish).not.toHaveBeenCalled();
  });

  it("collection-maintainer (no retry capability): FORBIDDEN", async () => {
    const useCase = new RetryScriptImportUseCase(
      mockUserService("collection-maintainer"),
      scriptImportsRepository,
      broker,
    );

    const result = await useCase.execute({ importId: IMPORT_ID });

    expect(result.isFailure()).toBe(true);
    expect(result.errorOrThrow().code).toBe("FORBIDDEN");
    expect(broker.publish).not.toHaveBeenCalled();
  });

  it("import not in error status: failure, nothing republished", async () => {
    scriptImportsRepository.resetImportForRetry.mockResolvedValue(
      Result.failure(new ScriptImportNotRetryable()),
    );
    const useCase = new RetryScriptImportUseCase(
      mockUserService("admin"),
      scriptImportsRepository,
      broker,
    );

    const result = await useCase.execute({ importId: IMPORT_ID });

    expect(result.isFailure()).toBe(true);
    expect(broker.publish).not.toHaveBeenCalled();
  });

  it("unknown import: failure (not found)", async () => {
    scriptImportsRepository.resetImportForRetry.mockResolvedValue(
      Result.failure(new ScriptImportNotFound()),
    );
    const useCase = new RetryScriptImportUseCase(
      mockUserService("admin"),
      scriptImportsRepository,
      broker,
    );

    const result = await useCase.execute({ importId: IMPORT_ID });

    expect(result.isFailure()).toBe(true);
    expect(broker.publish).not.toHaveBeenCalled();
  });
});
