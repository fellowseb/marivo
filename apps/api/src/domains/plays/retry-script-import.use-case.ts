import z from "zod";
import { Result } from "@marivo/utils";
import { hasCapability } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { ForbiddenError } from "../../shared/error.ts";
import type {
  ScriptImportNotFound,
  ScriptImportNotRetryable,
  ScriptImportsRepository,
} from "./script-imports.repository.ts";
import type { MessageBroker } from "../../infra/message-broker.ts";

export const RetryScriptImportUseCaseInputSchema = z.object({
  importId: z.string().length(36),
});

export const RetryScriptImportUseCaseOutputSchema = z.object({
  importId: z.string().length(36),
});

type RetryScriptImportUseCaseInput = z.infer<typeof RetryScriptImportUseCaseInputSchema>;
type RetryScriptImportUseCaseOutput = z.infer<typeof RetryScriptImportUseCaseOutputSchema>;

/**
 * Re-enqueue the processing job of a failed import. Admin-only
 * (`retry_script_import` capability); the worker resumes from the partial
 * chunk results left in storage (#262).
 */
export class RetryScriptImportUseCase extends AuthenticatedUseCase<{
  params: RetryScriptImportUseCaseInput;
  success: RetryScriptImportUseCaseOutput;
  failure: ForbiddenError | ScriptImportNotFound | ScriptImportNotRetryable;
}> {
  constructor(
    userContext: UserContextService,
    scriptImportsRepository: ScriptImportsRepository,
    broker: MessageBroker,
  ) {
    super(userContext);
    this.scriptImportsRepository = scriptImportsRepository;
    this.broker = broker;
  }

  async execute(
    input: RetryScriptImportUseCaseInput,
  ): Promise<
    Result<
      RetryScriptImportUseCaseOutput,
      ForbiddenError | ScriptImportNotFound | ScriptImportNotRetryable
    >
  > {
    const { role } = this.getUserContext();
    if (!hasCapability(role, "retry_script_import")) {
      return Result.failure(new ForbiddenError("Retrying imports requires the admin role"));
    }
    const reset = await this.scriptImportsRepository.resetImportForRetry({
      importId: input.importId,
    });
    if (reset.isFailure()) {
      return Result.failure(reset.errorOrThrow());
    }
    const filesResult = await this.scriptImportsRepository.getScriptImportFilesForProcessing(
      input.importId,
    );
    const { files } = filesResult.dataOrThrow();
    await this.broker.publish("process-script-text-files", {
      importId: input.importId,
      files: Object.keys(files),
    });
    return Result.ok({ importId: input.importId });
  }

  private scriptImportsRepository: ScriptImportsRepository;
  private broker: MessageBroker;
}
