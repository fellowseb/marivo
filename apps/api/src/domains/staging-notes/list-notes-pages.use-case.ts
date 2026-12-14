import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { StagingNoteMenuEntrySchema, archivedSubtreeIds } from "./staging-notes.models.ts";

export const ListNotesPagesUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const ListNotesPagesUseCaseOutputSchema = z.object({
  pages: z.array(StagingNoteMenuEntrySchema),
  /** true when the caller has stagingNotesAdmin: archived pages are included */
  canAdmin: z.boolean(),
});

type Input = z.infer<typeof ListNotesPagesUseCaseInputSchema>;
type Output = z.infer<typeof ListNotesPagesUseCaseOutputSchema>;

/**
 * Lists the notes menu tree of a play. Requires `stagingNotesRead`
 * (middleware on the route + here). Archived pages are only returned to
 * admins.
 */
export class ListNotesPagesUseCase extends AuthenticatedUseCase<{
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
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const all = await this.notesRepository.listPages(playId.dataOrThrow());
    // non-admins never see the Archived section nor anything moved under it
    const pages = canAdmin ? all : all.filter((p) => !archivedSubtreeIds(all).has(p.id));
    return Result.ok({ pages, canAdmin });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
