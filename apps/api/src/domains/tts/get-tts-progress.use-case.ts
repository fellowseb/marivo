import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsProgressSchema } from "./tts.models.ts";
import type { MessageBroker } from "../../infra/message-broker.ts";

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
    broker?: MessageBroker,
  ) {
    super(userContext);
    this.ttsRepository = ttsRepository;
    this.userPlaysRepository = userPlaysRepository;
    this.broker = broker;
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
    // plays created before the TTS feature never got a render job: enqueue one
    // (deduped by jobId so the polling UI doesn't spam the queue) when lines
    // have no clip row at all. Failed clips are NOT retried here (they fall
    // back to device speech at playback) — otherwise the polling UI would
    // re-render a moderated line forever (#326)
    const missingClips =
      progress.totalLines - (progress.readyLines + progress.pendingLines + progress.failedLines);
    if (this.broker && missingClips > 0) {
      await this.broker
        // NB: bullmq custom jobIds must not contain ":" — use dashes
        .publish("render-play-tts", { uri: input.uri }, { jobId: `render-play-tts-${input.uri}` })
        .catch(() => undefined);
    }
    return Result.ok({ progress, voice });
  }

  private ttsRepository: TtsRepository;
  private userPlaysRepository: UserPlaysRepository;
  private broker: MessageBroker | undefined;
}
