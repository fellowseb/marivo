import z from "zod";
import { Result } from "@marivo/utils";
import { AppError } from "../../shared/error.ts";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import type { Storage } from "../../infra/storage.ts";

export const StreamLineAudioUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  lineId: z.uuidv4(),
  /** true for section announcements — see GetLineAudioUseCase (#326) */
  announce: z.boolean().optional(),
});

type Input = z.infer<typeof StreamLineAudioUseCaseInputSchema>;

/** No ready clip for the line's current text: the client falls back to
 * on-device speech (404) (#326). */
export class TtsClipNotReady extends AppError {
  constructor(lineId: string) {
    super(`No ready TTS clip for line ${lineId}`, "NOT_FOUND");
  }
}

/**
 * The ready TTS clip's mp3 bytes, served by the API itself (GET /tts-audio).
 * Browsers cannot use the presigned Garage url directly: the signed host is
 * the internal docker one, and Garage answers no CORS preflight — which a
 * Web Audio MediaElementSource (waveform analyser) requires. Proxying keeps
 * the audio same-origin/CORS-clean for the webapp (#326).
 * Requires `scriptRead`.
 */
export class StreamLineAudioUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: { audio: Buffer; contentType: string };
  failure: PlayNotFound | PlayAccessForbidden | TtsClipNotReady;
}> {
  constructor(
    ttsRepository: TtsRepository,
    userPlaysRepository: UserPlaysRepository,
    storage: Storage,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.ttsRepository = ttsRepository;
    this.userPlaysRepository = userPlaysRepository;
    this.storage = storage;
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
      clip = await this.ttsRepository.getLatestReadyClipForLine(id, input.lineId, voice);
    }
    if (!clip) {
      return Result.failure(new TtsClipNotReady(input.lineId));
    }
    const audio = await this.storage.downloadBytes(clip.bucket, clip.audioKey);
    return Result.ok({ audio, contentType: "audio/mpeg" });
  }

  private ttsRepository: TtsRepository;
  private userPlaysRepository: UserPlaysRepository;
  private storage: Storage;
}
