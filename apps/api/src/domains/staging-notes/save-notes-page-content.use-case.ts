import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { EditorJsDocumentSchema } from "./staging-notes.models.ts";

export const SaveNotesPageContentUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  pageId: z.uuidv4(),
  content: EditorJsDocumentSchema,
});

export const SaveNotesPageContentUseCaseOutputSchema = z.object({
  lastModifiedDate: z.date(),
});

type Input = z.infer<typeof SaveNotesPageContentUseCaseInputSchema>;
type Output = z.infer<typeof SaveNotesPageContentUseCaseOutputSchema>;

/**
 * Autosave of a page's Editor.js document. Requires `stagingNotesWrite`
 * (editing existing pages); admins have it via the admin permission.
 * Last-write-wins per page.
 */
export class SaveNotesPageContentUseCase extends AuthenticatedUseCase<{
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
      permission: "stagingNotesWrite",
    });
    if (permission.isFailure()) {
      // admins can always write (owner bypasses inside checkPlayPermission
      // only for the asked permission, so check admin explicitly)
      const adminCheck = await this.userPlaysRepository.checkPlayPermission({
        uri: input.uri,
        permission: "stagingNotesAdmin",
      });
      if (adminCheck.isFailure()) {
        return Result.failure(permission.errorOrThrow());
      }
    }
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const saved = await this.notesRepository.savePageContent({
      playId: playId.dataOrThrow(),
      pageId: input.pageId,
      content: input.content,
    });
    if (saved.isFailure()) {
      return Result.failure(saved.errorOrThrow());
    }
    return Result.ok({ lastModifiedDate: saved.dataOrThrow() });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
}
