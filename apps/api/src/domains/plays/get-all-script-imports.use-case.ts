import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { AppError } from "../../shared/error.ts";
import type { ScriptImportsRepository } from "./script-imports.repository.ts";
import type { ScriptImport } from "./script-imports.models.ts";

export const GetAllScriptImportsUseCaseOutputSchema = z.array(
  z.object({
    id: z.string().length(36),
    createdAt: z.date(),
    status: z.enum(["uploading_files", "processing_files", "reviewing", "done", "error"]),
    error: z.string().nullable(),
    /** Processing progress in percent (0-100); 100 once reviewing/done/error. */
    progress: z.number().int().min(0).max(100),
    /** Imported script title, present when status is "reviewing". */
    title: z.string().nullable(),
  }),
);

type GetAllScriptImportsUseCaseOutput = z.infer<typeof GetAllScriptImportsUseCaseOutputSchema>;

export class GetAllScriptImportsUseCase extends AuthenticatedUseCase<{
  params: undefined;
  success: GetAllScriptImportsUseCaseOutput;
  failure: AppError;
}> {
  constructor(userContext: UserContextService, scriptImportsRepository: ScriptImportsRepository) {
    super(userContext);
    this.scriptImportsRepository = scriptImportsRepository;
  }

  async execute(): Promise<Result<GetAllScriptImportsUseCaseOutput, AppError>> {
    const imports = await this.scriptImportsRepository.getScriptImports();
    const result = imports.map((imp: ScriptImport) => ({
      id: imp.id,
      createdAt: imp.createdAt,
      status: imp.status,
      error: imp.status === "reviewing" ? null : imp.error,
      progress: imp.status === "reviewing" ? 100 : imp.progress,
      title: imp.status === "reviewing" ? imp.metadata.title : null,
    }));
    return Result.ok(result);
  }

  private scriptImportsRepository: ScriptImportsRepository;
}
