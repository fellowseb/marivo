import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";

export const DeleteNotesPageUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  pageId: z.uuidv4(),
});

export const DeleteNotesPageUseCaseOutputSchema = z.object({
  /** number of descendant pages that were cascade-deleted (for the UI warning) */
  deletedDescendants: z.number(),
});

type Input = z.infer<typeof DeleteNotesPageUseCaseInputSchema>;
type Output = z.infer<typeof DeleteNotesPageUseCaseOutputSchema>;

/**
 * Hard-deletes a page; descendants cascade via FK. Requires
 * `stagingNotesAdmin`.
 */
export class DeleteNotesPageUseCase extends AuthenticatedUseCase<{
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
      permission: "stagingNotesAdmin",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const id = playId.dataOrThrow();
    const descendants = await this.notesRepository.countDescendants(input.pageId);
    const deleted = await this.notesRepository.deletePage(id, input.pageId);
    if (deleted.isFailure()) {
      return Result.failure(deleted.errorOrThrow());
    }
    return Result.ok({ deletedDescendants: descendants });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
