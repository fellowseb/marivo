import z from "zod";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { ScriptImportNotFound, ScriptImportsRepository } from "./script-imports.repository.ts";

export const SetScriptImportProgressUseCaseInputSchema = z.object({
  importId: z.string().length(36),
  /** progress in percent, 0-100 */
  progress: z.number().int().min(0).max(100),
});

type SetScriptImportProgressUseCaseInput = z.infer<
  typeof SetScriptImportProgressUseCaseInputSchema
>;

/**
 * Called by the worker while processing an import, so the UI can display a
 * live progress percent in the Ongoing imports section.
 */
export class SetScriptImportProgressUseCase extends AuthenticatedUseCase<{
  params: SetScriptImportProgressUseCaseInput;
  success: undefined;
  failure: ScriptImportNotFound;
}> {
  constructor(userContext: UserContextService, scriptImportsRepository: ScriptImportsRepository) {
    super(userContext);
    this.scriptImportsRepository = scriptImportsRepository;
  }

  async execute(input: SetScriptImportProgressUseCaseInput) {
    return await this.scriptImportsRepository.setScriptImportProgress(input);
  }

  private scriptImportsRepository: ScriptImportsRepository;
}
