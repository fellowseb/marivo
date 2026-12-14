import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { StagingNotePageSchema, SLUG_REGEX } from "./staging-notes.models.ts";

export const CreateNotesPageUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  title: z.string().min(1).max(200),
  slug: z.string().max(100).regex(SLUG_REGEX).optional(),
  icon: z.string().max(64).optional(),
  description: z.string().max(2000).optional(),
  parentId: z.uuidv4().nullable().optional(),
  relatedEntityType: z.string().max(32).nullable().optional(),
  relatedEntityId: z.string().max(64).nullable().optional(),
});

export const CreateNotesPageUseCaseOutputSchema = z.object({
  page: StagingNotePageSchema,
});

type Input = z.infer<typeof CreateNotesPageUseCaseInputSchema>;
type Output = z.infer<typeof CreateNotesPageUseCaseOutputSchema>;

/**
 * Creates a page (menu entry + page couple). Requires `stagingNotesAdmin` —
 * writers cannot create pages (#320).
 */
export class CreateNotesPageUseCase extends AuthenticatedUseCase<{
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
    const page = await this.notesRepository.createPage({
      playId: playId.dataOrThrow(),
      title: input.title,
      slug: input.slug,
      icon: input.icon,
      description: input.description,
      parentId: input.parentId ?? null,
      relatedEntityType: input.relatedEntityType ?? null,
      relatedEntityId: input.relatedEntityId ?? null,
    });
    return Result.ok({ page });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
