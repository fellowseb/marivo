import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { TtsRepository } from "./tts.repository.ts";
import { UserNotFound } from "../user-preferences/user-preferences.repository.ts";
import { TtsPreferencesSchema } from "./tts.models.ts";

export const SetTtsPreferencesUseCaseInputSchema = z.object({
  preferences: TtsPreferencesSchema,
});

export const SetTtsPreferencesUseCaseOutputSchema = z.object({
  preferences: TtsPreferencesSchema,
});

type Input = z.infer<typeof SetTtsPreferencesUseCaseInputSchema>;
type Output = z.infer<typeof SetTtsPreferencesUseCaseOutputSchema>;

/**
 * Persist the current user's TTS playback preferences (engine, rate)
 * (#326).
 */
export class SetTtsPreferencesUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: UserNotFound;
}> {
  constructor(ttsRepository: TtsRepository, userContext: UserContextService) {
    super(userContext);
    this.ttsRepository = ttsRepository;
  }

  async execute(input: Input) {
    const result = await this.ttsRepository.setTtsPreferences(input.preferences);
    if (result.isFailure()) {
      return Result.failure(result.errorOrThrow());
    }
    return Result.ok({ preferences: result.dataOrThrow() });
  }

  private ttsRepository: TtsRepository;
}
