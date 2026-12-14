import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { StagingNoteMenuEntrySchema, SLUG_REGEX } from "./staging-notes.models.ts";

export const UpdateNotesPageUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  pageId: z.uuidv4(),
  title: z.string().min(1).max(200).optional(),
  slug: z.string().max(100).regex(SLUG_REGEX).optional(),
  icon: z.string().max(64).optional(),
  description: z.string().max(2000).optional(),
  parentId: z.uuidv4().nullable().optional(),
  position: z.number().int().min(0).optional(),
  archived: z.boolean().optional(),
  relatedEntityType: z.string().max(32).nullable().optional(),
  relatedEntityId: z.string().max(64).nullable().optional(),
});

export const UpdateNotesPageUseCaseOutputSchema = z.object({
  page: StagingNoteMenuEntrySchema,
});

type Input = z.infer<typeof UpdateNotesPageUseCaseInputSchema>;
type Output = z.infer<typeof UpdateNotesPageUseCaseOutputSchema>;

/**
 * Admin edit of a page's menu metadata (rename, re-icon, move, reorder,
 * archive/unarchive, DB link). Requires `stagingNotesAdmin`.
 */
export class UpdateNotesPageUseCase extends AuthenticatedUseCase<{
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
    const updated = await this.notesRepository.updatePage(playId.dataOrThrow(), input.pageId, {
      title: input.title,
      slug: input.slug,
      icon: input.icon,
      description: input.description,
      parentId: input.parentId,
      position: input.position,
      archived: input.archived,
      relatedEntityType: input.relatedEntityType,
      relatedEntityId: input.relatedEntityId,
    });
    if (updated.isFailure()) {
      return Result.failure(updated.errorOrThrow());
    }
    return Result.ok({ page: updated.dataOrThrow() });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
