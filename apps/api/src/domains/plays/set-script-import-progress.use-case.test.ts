import { describe, it, expect, vi, beforeEach } from "vitest";
import { Result } from "@marivo/utils";
import {
  SetScriptImportProgressUseCase,
  SetScriptImportProgressUseCaseInputSchema,
} from "./set-script-import-progress.use-case.ts";
import { ScriptImportNotFound, type ScriptImportsRepository } from "./script-imports.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";

const IMPORT_ID = "550e8400-e29b-41d4-a716-446655440000";

function mockUserService(): UserContextService {
  return { get: () => ({ userId: 1 }) } as unknown as UserContextService;
}

describe("SetScriptImportProgressUseCase", () => {
  let scriptImportsRepository: vi.Mocked<ScriptImportsRepository>;
  let useCase: SetScriptImportProgressUseCase;

  beforeEach(() => {
    scriptImportsRepository = {
      setScriptImportProgress: vi.fn(),
    } as unknown as vi.Mocked<ScriptImportsRepository>;
    useCase = new SetScriptImportProgressUseCase(mockUserService(), scriptImportsRepository);
  });

  it("happy path: forwards the progress percent to the repository", async () => {
    scriptImportsRepository.setScriptImportProgress.mockResolvedValue(Result.ok(undefined));

    const result = await useCase.execute({ importId: IMPORT_ID, progress: 42 });

    expect(result.isOk()).toBe(true);
    expect(scriptImportsRepository.setScriptImportProgress).toHaveBeenCalledWith({
      importId: IMPORT_ID,
      progress: 42,
    });
  });

  it("fails when the import does not exist", async () => {
    scriptImportsRepository.setScriptImportProgress.mockResolvedValue(
      Result.failure(new ScriptImportNotFound()),
    );

    const result = await useCase.execute({ importId: IMPORT_ID, progress: 10 });

    expect(result.isFailure()).toBe(true);
  });

  it("input schema rejects out-of-range progress", () => {
    expect(
      SetScriptImportProgressUseCaseInputSchema.safeParse({ importId: IMPORT_ID, progress: 101 })
        .success,
    ).toBe(false);
    expect(
      SetScriptImportProgressUseCaseInputSchema.safeParse({ importId: IMPORT_ID, progress: -1 })
        .success,
    ).toBe(false);
    expect(
      SetScriptImportProgressUseCaseInputSchema.safeParse({ importId: IMPORT_ID, progress: 42.5 })
        .success,
    ).toBe(false);
    expect(
      SetScriptImportProgressUseCaseInputSchema.safeParse({ importId: IMPORT_ID, progress: 100 })
        .success,
    ).toBe(true);
  });
});
