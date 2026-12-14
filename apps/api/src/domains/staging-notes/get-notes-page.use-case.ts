import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { StagingNotePageSchema, archivedSubtreeIds } from "./staging-notes.models.ts";

export const GetNotesPageUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  slug: z.string().max(100),
});

export const GetNotesPageUseCaseOutputSchema = z.object({
  page: StagingNotePageSchema,
  canAdmin: z.boolean(),
  canWrite: z.boolean(),
});

type Input = z.infer<typeof GetNotesPageUseCaseInputSchema>;
type Output = z.infer<typeof GetNotesPageUseCaseOutputSchema>;

/**
 * Gets one notes page (with its Editor.js content) by slug. Requires
 * `stagingNotesRead`. Archived pages are only visible to admins.
 */
export class GetNotesPageUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden;
}> {
  constructor(
    notesRepository: StagingNotesRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.notesRepository = notesRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(input: Input) {
    const permission = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "stagingNotesRead",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const adminCheck = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "stagingNotesAdmin",
    });
    const canAdmin = adminCheck.isOk();
    const writeCheck = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "stagingNotesWrite",
    });
    const canWrite = canAdmin || writeCheck.isOk();
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const page = await this.notesRepository.getPageBySlug(playId.dataOrThrow(), input.slug);
    if (page.isFailure()) {
      return Result.failure(page.errorOrThrow());
    }
    if (!canAdmin) {
      // archived pages — and anything under the Archived section — are
      // invisible to non-admins
      const all = await this.notesRepository.listPages(playId.dataOrThrow());
      if (archivedSubtreeIds(all).has(page.dataOrThrow().id)) {
        return Result.failure(new PlayNotFound(input.slug));
      }
    }
    return Result.ok({ page: page.dataOrThrow(), canAdmin, canWrite });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
