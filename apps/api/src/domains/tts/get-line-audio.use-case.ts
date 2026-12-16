import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsAudioClipSchema } from "./tts.models.ts";

export const GetLineAudioUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  lineId: z.uuidv4(),
  /** true for section announcements (heading-path text keyed by the heading's
   * line id): the clip whose text hash matches the announcement, not the
   * line's own text (#326) */
  announce: z.boolean().optional(),
});

export const GetLineAudioUseCaseOutputSchema = z.object({
  clip: TtsAudioClipSchema.nullable(),
  /**
   * API-relative url streaming the clip's mp3 (GET /tts-audio). NOT a
   * presigned Garage url: the signed host is internal and Garage has no
   * CORS, so the browser couldn't play/analyse it. Null when no current clip.
   */
  url: z.string().nullable(),
});

type Input = z.infer<typeof GetLineAudioUseCaseInputSchema>;
type Output = z.infer<typeof GetLineAudioUseCaseOutputSchema>;

/**
 * The ready TTS clip matching a line's current text, plus the API-relative
 * streaming url (GET /tts-audio?..., see tts-audio.route.ts). When the line has
 * no current clip (not rendered yet / text changed), clip and url are null
 * and the client falls back to on-device speech synthesis (#326).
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
    let clip = await this.ttsRepository.getCurrentClip(id, input.lineId, voice);
    if (!clip && input.announce) {
      // announcement: newest ready clip for the heading line, whatever hash
      clip = await this.ttsRepository.getLatestReadyClipForLine(id, input.lineId, voice);
    }
    if (!clip) {
      return Result.ok({ clip: null, url: null });
    }
    const url = `/tts-audio?uri=${encodeURIComponent(input.uri)}&lineId=${input.lineId}${input.announce ? "&announce=1" : ""}`;
    return Result.ok({ clip, url });
  }

  private ttsRepository: TtsRepository;
  private userPlaysRepository: UserPlaysRepository;
}
