import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { TtsRepository } from "./tts.repository.ts";
import { UserNotFound } from "../user-preferences/user-preferences.repository.ts";
import { TtsPreferencesSchema } from "./tts.models.ts";

export const GetTtsPreferencesUseCaseOutputSchema = z.object({
  preferences: TtsPreferencesSchema,
});

type Output = z.infer<typeof GetTtsPreferencesUseCaseOutputSchema>;

/**
 * Current user's TTS playback preferences (engine, rate) — user-scoped,
 * no play permission needed (#326).
 */
export class GetTtsPreferencesUseCase extends AuthenticatedUseCase<{
  params: Record<string, never>;
  success: Output;
  failure: UserNotFound;
}> {
  constructor(ttsRepository: TtsRepository, userContext: UserContextService) {
    super(userContext);
    this.ttsRepository = ttsRepository;
  }

  async execute() {
    const result = await this.ttsRepository.getTtsPreferences();
    if (result.isFailure()) {
      return Result.failure(result.errorOrThrow());
    }
    return Result.ok({ preferences: result.dataOrThrow() });
  }

  private ttsRepository: TtsRepository;
}
