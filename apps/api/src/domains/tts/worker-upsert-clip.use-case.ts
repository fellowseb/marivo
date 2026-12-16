import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { InternalServerError } from "../../shared/error.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsAudioClipSchema, TtsClipStatusSchema } from "./tts.models.ts";

export const WorkerUpsertClipUseCaseInputSchema = z.object({
  playId: z.number(),
  lineId: z.uuidv4(),
  textHash: z.string().length(64),
  voice: z.string().max(64),
  bucket: z.string().max(64),
  audioKey: z.string().max(512),
  bytes: z.number().int().positive().nullable(),
  durationMs: z.number().int().positive().nullable(),
  status: TtsClipStatusSchema,
  errorMessage: z.string().max(2000).optional().default(""),
});

export const WorkerUpsertClipUseCaseOutputSchema = z.object({
  clip: TtsAudioClipSchema,
});

type Input = z.infer<typeof WorkerUpsertClipUseCaseInputSchema>;
type Output = z.infer<typeof WorkerUpsertClipUseCaseOutputSchema>;

/**
 * Worker-facing (API key): insert/update a TTS clip row after rendering (or
 * mark it failed) (#326).
 */
export class WorkerUpsertClipUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: InternalServerError;
}> {
  constructor(ttsRepository: TtsRepository, userContext: UserContextService) {
    super(userContext);
    this.ttsRepository = ttsRepository;
  }

  async execute(input: Input): Promise<Result<Output, InternalServerError>> {
    const clip = await this.ttsRepository.upsertClip(input);
    return Result.ok({ clip });
  }

  private ttsRepository: TtsRepository;
}
