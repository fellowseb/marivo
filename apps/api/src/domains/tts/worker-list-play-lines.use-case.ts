import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { PlayNotFound } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { TtsAnnouncementSchema, TtsPlayLineSchema } from "./tts.models.ts";

export const WorkerListPlayLinesUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const WorkerListPlayLinesUseCaseOutputSchema = z.object({
  playId: z.number(),
  voice: z.string(),
  lines: z.array(TtsPlayLineSchema),
  /** section announcements to render too, keyed by the heading's line id with
   * the heading-path text ("Act I Scene 2", Title excluded) (#326) */
  announcements: z.array(TtsAnnouncementSchema),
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
    const headings = await this.ttsRepository.listHeadingsForTts(id);
    // heading path per heading (stack by level, Title = level 0 excluded)
    const announcements: { lineId: string; text: string }[] = [];
    const stack: { level: number; text: string }[] = [];
    for (const h of headings) {
      const level = h.headingLevel ?? 1;
      while (stack.length && (stack[stack.length - 1]?.level ?? 0) >= level) stack.pop();
      stack.push({ level, text: h.text });
      const path = stack.filter((s) => s.level >= 1).map((s) => s.text);
      if (path.length > 0) announcements.push({ lineId: h.lineId, text: path.join(" ") });
    }
    return Result.ok({ playId: id, voice, lines, announcements });
  }

  private ttsRepository: TtsRepository;
}
