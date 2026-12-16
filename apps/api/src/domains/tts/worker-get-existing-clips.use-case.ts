import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { InternalServerError } from "../../shared/error.ts";
import { TtsRepository } from "./tts.repository.ts";

export const WorkerGetExistingClipsUseCaseInputSchema = z.object({
  playId: z.number(),
  voice: z.string().max(64),
});

export const WorkerGetExistingClipsUseCaseOutputSchema = z.object({
  clips: z.array(
    z.object({
      lineId: z.uuidv4(),
      textHash: z.string().length(64),
      status: z.enum(["pending", "ready", "failed"]),
    }),
  ),
});

type Input = z.infer<typeof WorkerGetExistingClipsUseCaseInputSchema>;
type Output = z.infer<typeof WorkerGetExistingClipsUseCaseOutputSchema>;

/**
 * Worker-facing (API key): existing clip rows for (play, voice) so the
 * "render-play-tts" job skips lines whose text is unchanged (#326).
 */
export class WorkerGetExistingClipsUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: InternalServerError;
}> {
  constructor(ttsRepository: TtsRepository, userContext: UserContextService) {
    super(userContext);
    this.ttsRepository = ttsRepository;
  }

  async execute(input: Input): Promise<Result<Output, InternalServerError>> {
    const clips = await this.ttsRepository.listExistingClips(input.playId, input.voice);
    return Result.ok({ clips });
  }

  private ttsRepository: TtsRepository;
}
