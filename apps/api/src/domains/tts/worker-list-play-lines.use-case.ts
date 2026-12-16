import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsPlayLineSchema } from "./tts.models.ts";

export const WorkerListPlayLinesUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const WorkerListPlayLinesUseCaseOutputSchema = z.object({
  playId: z.number(),
  voice: z.string(),
  lines: z.array(TtsPlayLineSchema),
});

type Input = z.infer<typeof WorkerListPlayLinesUseCaseInputSchema>;
type Output = z.infer<typeof WorkerListPlayLinesUseCaseOutputSchema>;

/**
 * Worker-facing (API key): the play's speakable lines with their current
 * saved text, plus the play id and TTS voice. Entry point of the
 * "render-play-tts" job (#326).
 */
export class WorkerListPlayLinesUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound;
}> {
  constructor(ttsRepository: TtsRepository, userContext: UserContextService) {
    super(userContext);
    this.ttsRepository = ttsRepository;
  }

  async execute(input: Input) {
    const playId = await this.ttsRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const id = playId.dataOrThrow();
    const voice = await this.ttsRepository.getPlayTtsVoice(id);
    const lines = await this.ttsRepository.listPlayLinesForTts(id);
    return Result.ok({ playId: id, voice, lines });
  }

  private ttsRepository: TtsRepository;
}
