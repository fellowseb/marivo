import { publicProcedure, router } from "../../trpc.ts";
import { handleUseCase } from "../../shared/trpc-delivery.ts";
import { requirePlayPermission } from "../plays/play-permission.middleware.ts";
import { providers } from "./tts.providers.ts";
import {
  GetTtsProgressUseCaseInputSchema,
  GetTtsProgressUseCaseOutputSchema,
} from "./get-tts-progress.use-case.ts";
import {
  GetLineAudioUseCaseInputSchema,
  GetLineAudioUseCaseOutputSchema,
} from "./get-line-audio.use-case.ts";
import { GetTtsPreferencesUseCaseOutputSchema } from "./get-tts-preferences.use-case.ts";
import {
  SetTtsPreferencesUseCaseInputSchema,
  SetTtsPreferencesUseCaseOutputSchema,
} from "./set-tts-preferences.use-case.ts";

export default router({
  getPreferences: publicProcedure
    .output(GetTtsPreferencesUseCaseOutputSchema)
    .query(handleUseCase(providers.GetTtsPreferencesUseCase)),
  setPreferences: publicProcedure
    .input(SetTtsPreferencesUseCaseInputSchema)
    .output(SetTtsPreferencesUseCaseOutputSchema)
    .mutation(handleUseCase(providers.SetTtsPreferencesUseCase)),
  progress: publicProcedure
    .input(GetTtsProgressUseCaseInputSchema)
    .use(requirePlayPermission("scriptRead"))
    .output(GetTtsProgressUseCaseOutputSchema)
    .query(handleUseCase(providers.GetTtsProgressUseCase)),
  lineAudio: publicProcedure
    .input(GetLineAudioUseCaseInputSchema)
    .use(requirePlayPermission("scriptRead"))
    .output(GetLineAudioUseCaseOutputSchema)
    .query(handleUseCase(providers.GetLineAudioUseCase)),
});
