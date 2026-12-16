import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsAudioClipSchema } from "./tts.models.ts";
import { getStorage } from "../../infra/storage.ts";

/** presigned GET lifetime for playback: a memorization session can last an
 * hour, so the url must outlive the default 15 min */
const TTS_DOWNLOAD_EXPIRES_IN_SECONDS = 3600;

export const GetLineAudioUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  lineId: z.uuidv4(),
});

export const GetLineAudioUseCaseOutputSchema = z.object({
  clip: TtsAudioClipSchema.nullable(),
  /** presigned GET for the clip's audio object; null when no current clip */
  url: z.string().nullable(),
});

type Input = z.infer<typeof GetLineAudioUseCaseInputSchema>;
type Output = z.infer<typeof GetLineAudioUseCaseOutputSchema>;

/**
 * The ready TTS clip matching a line's current text, plus a presigned
 * download url. When the line has no current clip (not rendered yet / text
 * changed), clip and url are null and the client falls back to on-device
 * speech synthesis (#326).
 * Requires `scriptRead`.
 */
export class GetLineAudioUseCase extends AuthenticatedUseCase<{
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
    const clip = await this.ttsRepository.getCurrentClip(id, input.lineId, voice);
    if (!clip) {
      return Result.ok({ clip: null, url: null });
    }
    const url = await getStorage().presignDownload(
      clip.bucket,
      clip.audioKey,
      TTS_DOWNLOAD_EXPIRES_IN_SECONDS,
    );
    return Result.ok({ clip, url });
  }

  private ttsRepository: TtsRepository;
  private userPlaysRepository: UserPlaysRepository;
}
