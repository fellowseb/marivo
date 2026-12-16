import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsProgressSchema } from "./tts.models.ts";

export const GetTtsProgressUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const GetTtsProgressUseCaseOutputSchema = z.object({
  progress: TtsProgressSchema,
  voice: z.string(),
});

type Input = z.infer<typeof GetTtsProgressUseCaseInputSchema>;
type Output = z.infer<typeof GetTtsProgressUseCaseOutputSchema>;

/**
 * Render progress of the play's TTS clips (memorization "preparing audio…"
 * indicator, #326). Requires `scriptRead`.
 */
export class GetTtsProgressUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden;
}> {
  constructor(
    ttsRepository: TtsRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.ttsRepository = ttsRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(input: Input) {
    const permission = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "scriptRead",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.ttsRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const id = playId.dataOrThrow();
    const voice = await this.ttsRepository.getPlayTtsVoice(id);
    const progress = await this.ttsRepository.progressForPlay(id, voice);
    return Result.ok({ progress, voice });
  }

  private ttsRepository: TtsRepository;
  private userPlaysRepository: UserPlaysRepository;
}
