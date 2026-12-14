import z from "zod";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Result } from "@marivo/utils";
import { AppError } from "../../shared/error.ts";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { NOTES_IMAGES_BUCKET, type Storage } from "../../infra/storage.ts";

export const MAX_NOTES_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const NOTES_IMAGE_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
] as const;

export type NotesImageContentType = (typeof NOTES_IMAGE_CONTENT_TYPES)[number];

export const EXT_BY_CONTENT_TYPE: Record<NotesImageContentType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

export class UnsupportedImageTypeError extends AppError {
  constructor(contentType: string) {
    super(`Unsupported image type: "${contentType}"`, "BAD_REQUEST");
  }
}

export class ImageTooLargeError extends AppError {
  constructor(size: number) {
    super(`Image too large: ${size} bytes (max ${MAX_NOTES_IMAGE_BYTES})`, "BAD_REQUEST");
  }
}

export const UploadNotesImageUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  fileName: z.string().min(1).max(255),
  contentType: z.string().max(64),
  /** raw file bytes */
  data: z.instanceof(Buffer),
});

export const UploadNotesImageUseCaseOutputSchema = z.object({
  /** permanent public url of the uploaded object (web endpoint) */
  url: z.string(),
  key: z.string(),
});

type Input = z.infer<typeof UploadNotesImageUseCaseInputSchema>;
type Output = z.infer<typeof UploadNotesImageUseCaseOutputSchema>;

/**
 * Uploads one image for a staging-notes page into the public notes-images
 * bucket, at a play-scoped unguessable key `plays/<playId>/notes/<uuid>.<ext>`.
 * Requires `stagingNotesWrite` (route middleware + here).
 *
 * The upload goes through the API (not a presigned browser PUT) because
 * Garage's S3 API does not answer CORS preflights.
 */
export class UploadNotesImageUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden | UnsupportedImageTypeError | ImageTooLargeError;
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
    if (!NOTES_IMAGE_CONTENT_TYPES.includes(input.contentType as NotesImageContentType)) {
      return Result.failure(new UnsupportedImageTypeError(input.contentType));
    }
    if (input.data.length > MAX_NOTES_IMAGE_BYTES) {
      return Result.failure(new ImageTooLargeError(input.data.length));
    }
    const playId = await this.notesRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    // the stored key never contains client input: uuid + allowlisted extension
    const ext = EXT_BY_CONTENT_TYPE[input.contentType as NotesImageContentType];
    const key = `plays/${playId.dataOrThrow()}/notes/${randomUUID()}.${ext}`;
    await this.storage.upload(
      NOTES_IMAGES_BUCKET,
      key,
      Readable.from(input.data) as unknown as ReadableStream,
    );
    return Result.ok({
      url: this.storage.publicUrl(NOTES_IMAGES_BUCKET, key),
      key,
    });
  }

  private notesRepository: StagingNotesRepository;
  private userPlaysRepository: UserPlaysRepository;
  private storage: Storage;
}
