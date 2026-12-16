import z from "zod";
import { Result } from "@marivo/utils";
import { AppError } from "../../shared/error.ts";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { getStorage, TTS_CACHE_BUCKET } from "../../infra/storage.ts";

export const PRESIGNED_UPLOAD_EXPIRES_IN_SECONDS = 900; // 15 min

export class InvalidTtsKeyError extends AppError {
  constructor(key: string) {
    super(`Invalid TTS object key: "${key}"`, "BAD_REQUEST");
  }
}

export const WorkerGetUploadUrlUseCaseInputSchema = z.object({
  playId: z.number(),
  key: z.string().min(1).max(512),
});

export const WorkerGetUploadUrlUseCaseOutputSchema = z.object({
  url: z.string(),
  bucket: z.string(),
  key: z.string(),
  expiresAt: z.date(),
});

type Input = z.infer<typeof WorkerGetUploadUrlUseCaseInputSchema>;
type Output = z.infer<typeof WorkerGetUploadUrlUseCaseOutputSchema>;

/**
 * Worker-facing (API key): presigned PUT url for one TTS audio object. The
 * key must stay under `plays/<playId>/` in the tts-cache bucket (#326).
 */
export class WorkerGetUploadUrlUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: InvalidTtsKeyError;
}> {
  constructor(userContext: UserContextService) {
    super(userContext);
  }

  async execute(input: Input) {
    const prefix = `plays/${input.playId}/`;
    if (
      !input.key.startsWith(prefix) ||
      input.key.slice(prefix.length).startsWith("/") ||
      input.key.split("/").some((segment) => segment === ".." || segment === "")
    ) {
      return Result.failure(new InvalidTtsKeyError(input.key));
    }
    const url = await getStorage().presignUpload(
      TTS_CACHE_BUCKET,
      input.key,
      PRESIGNED_UPLOAD_EXPIRES_IN_SECONDS,
      "audio/mpeg",
    );
    return Result.ok({
      url,
      bucket: TTS_CACHE_BUCKET,
      key: input.key,
      expiresAt: new Date(Date.now() + PRESIGNED_UPLOAD_EXPIRES_IN_SECONDS * 1000),
    });
  }
}
