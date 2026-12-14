import z from "zod";
import { randomUUID } from "node:crypto";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { NOTES_IMAGES_BUCKET, type Storage } from "../../infra/storage.ts";

export const NOTES_IMAGE_UPLOAD_URL_EXPIRES_IN_SECONDS = 900; // 15 min

export const NOTES_IMAGE_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
] as const;

const EXT_BY_CONTENT_TYPE: Record<(typeof NOTES_IMAGE_CONTENT_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

export const GetNotesImageUploadUrlUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  /** original file name — only its extension is relevant, the stored key is a uuid */
  fileName: z.string().min(1).max(255),
  contentType: z.enum(NOTES_IMAGE_CONTENT_TYPES),
});

export const GetNotesImageUploadUrlUseCaseOutputSchema = z.object({
  /** presigned PUT url the client uploads the file to (send contentType as Content-Type) */
  uploadUrl: z.string(),
  /** permanent public url of the object once uploaded (web endpoint, virtual-host style) */
  publicUrl: z.string(),
  key: z.string(),
  expiresAt: z.date(),
});

type Input = z.infer<typeof GetNotesImageUploadUrlUseCaseInputSchema>;
type Output = z.infer<typeof GetNotesImageUploadUrlUseCaseOutputSchema>;

/**
 * Mints a short-lived presigned PUT url for one image of a staging-notes
 * page, scoped to `plays/<playId>/notes/<uuid>.<ext>` in the public
 * notes-images bucket. Requires `stagingNotesWrite` (middleware on the
 * route + here).
 */
export class GetNotesImageUploadUrlUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden;
}> {
  constructor(
    notesRepository: StagingNotesRepository,
    userPlaysRepository: UserPlaysRepository,
    storage: Storage,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.notesRepository = notesRepository;
    this.userPlaysRepository = userPlaysRepository;
    this.storage = storage;
  }

  async execute(input: Input) {
    const permission = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "stagingNotesWrite",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    // the stored key never contains client input: uuid + allowlisted extension
    const ext = EXT_BY_CONTENT_TYPE[input.contentType];
    const key = `plays/${playId.dataOrThrow()}/notes/${randomUUID()}.${ext}`;
    // signed with the browser-reachable endpoint: the webapp PUTs directly
    const uploadUrl = await this.storage.presignPublicUpload(
      NOTES_IMAGES_BUCKET,
      key,
      NOTES_IMAGE_UPLOAD_URL_EXPIRES_IN_SECONDS,
      input.contentType,
    );
    return Result.ok({
      uploadUrl,
      publicUrl: this.storage.publicUrl(NOTES_IMAGES_BUCKET, key),
      key,
      expiresAt: new Date(Date.now() + NOTES_IMAGE_UPLOAD_URL_EXPIRES_IN_SECONDS * 1000),
    });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
  private storage: Storage;
}
