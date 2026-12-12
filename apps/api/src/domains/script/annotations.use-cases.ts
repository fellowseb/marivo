import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, type UserContextService } from "../../shared/use-case.ts";
import { AppError } from "../../shared/error.ts";
import type {
  PlayAccessForbidden,
  PlayNotFound,
  UserPlaysRepository,
} from "../plays/user-plays.repository.ts";
import { AnnotationsRepository } from "./annotations.repository.ts";
import { ScriptAnnotationSchema, type ScriptAnnotation } from "./annotations.models.ts";

export class AnnotationLineNotFound extends AppError {
  constructor(lineId: string) {
    super(`Line ${lineId} not found in this play's script`, "NOT_FOUND");
  }
}

export class AnnotationRangeInvalid extends AppError {
  constructor(detail: string) {
    super(`Invalid annotation range: ${detail}`, "BAD_REQUEST");
  }
}

export class AnnotationNotFound extends AppError {
  constructor(annotationId: string) {
    super(`Annotation ${annotationId} not found in this play's script`, "NOT_FOUND");
  }
}

const uriInput = z.object({
  uri: z.uuid(),
  from: z.enum(["play", "collection"]).default("play"),
});

export const ListAnnotationsUseCaseInputSchema = uriInput;
export const ListAnnotationsUseCaseOutputSchema = z.object({
  annotations: z.array(ScriptAnnotationSchema),
});

export const CreateAnnotationUseCaseInputSchema = uriInput.extend({
  lineId: z.uuidv4(),
  text: z.string().min(1).max(4000),
  /** char offsets of the annotated word range; omitted = whole line */
  startChar: z.number().int().nonnegative().optional(),
  endChar: z.number().int().positive().optional(),
});
export const CreateAnnotationUseCaseOutputSchema = ScriptAnnotationSchema;

export const DeleteAnnotationUseCaseInputSchema = uriInput.extend({
  annotationId: z.uuidv4(),
});
export const DeleteAnnotationUseCaseOutputSchema = z.object({
  deleted: z.boolean(),
});

type ListInput = z.infer<typeof ListAnnotationsUseCaseInputSchema>;
type CreateInput = z.infer<typeof CreateAnnotationUseCaseInputSchema>;

/**
 * List the annotations of a play's script. Read is gated by the
 * annotationsRead play permission (middleware + use-case check, #310).
 */
export class ListAnnotationsUseCase extends AuthenticatedUseCase<{
  params: ListInput;
  success: { annotations: ScriptAnnotation[] };
  failure: PlayNotFound | PlayAccessForbidden;
}> {
  private annotationsRepository: AnnotationsRepository;
  private userPlaysRepository: UserPlaysRepository;

  constructor(
    annotationsRepository: AnnotationsRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.annotationsRepository = annotationsRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(params: ListInput) {
    const scriptIdRes = await this.userPlaysRepository.getScriptIdForPermission({
      uri: params.uri,
      permission: "annotationsRead",
    });
    if (scriptIdRes.isFailure()) return Result.failure(scriptIdRes.errorOrThrow());
    const annotations = await this.annotationsRepository.listByScript(scriptIdRes.dataOrThrow());
    return Result.ok({ annotations });
  }
}

/**
 * Create an annotation on a line of the play's script (#310). Write is
 * gated by annotationsWrite; when a word range is given it is validated
 * against the line's current saved text.
 */
export class CreateAnnotationUseCase extends AuthenticatedUseCase<{
  params: CreateInput;
  success: ScriptAnnotation;
  failure: PlayNotFound | PlayAccessForbidden | AnnotationLineNotFound | AnnotationRangeInvalid;
}> {
  private annotationsRepository: AnnotationsRepository;
  private userPlaysRepository: UserPlaysRepository;

  constructor(
    annotationsRepository: AnnotationsRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.annotationsRepository = annotationsRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(params: CreateInput) {
    const scriptIdRes = await this.userPlaysRepository.getScriptIdForPermission({
      uri: params.uri,
      permission: "annotationsWrite",
    });
    if (scriptIdRes.isFailure()) return Result.failure(scriptIdRes.errorOrThrow());
    const scriptId = scriptIdRes.dataOrThrow();

    if (!(await this.annotationsRepository.lineExists(scriptId, params.lineId))) {
      return Result.failure(new AnnotationLineNotFound(params.lineId));
    }

    let startChar: number | null = null;
    let endChar: number | null = null;
    if (params.startChar !== undefined || params.endChar !== undefined) {
      // a range must be complete and valid
      const sc = params.startChar;
      const ec = params.endChar;
      if (sc === undefined || ec === undefined) {
        return Result.failure(
          new AnnotationRangeInvalid("startChar and endChar must be provided together"),
        );
      }
      const text = await this.annotationsRepository.getSavedLineText(scriptId, params.lineId);
      const len = text?.length ?? 0;
      if (sc >= ec) {
        return Result.failure(new AnnotationRangeInvalid("startChar must be < endChar"));
      }
      if (text === null || ec > len) {
        return Result.failure(
          new AnnotationRangeInvalid(`endChar ${ec} beyond line text length ${len}`),
        );
      }
      startChar = sc;
      endChar = ec;
    }

    const created = await this.annotationsRepository.create({
      scriptId,
      lineId: params.lineId,
      startChar,
      endChar,
      text: params.text,
    });
    return Result.ok(created);
  }
}

type DeleteInput = z.infer<typeof DeleteAnnotationUseCaseInputSchema>;

/**
 * Delete an annotation of the play's script (#310). Gated by the
 * annotationsDelete play permission (middleware + use-case check).
 */
export class DeleteAnnotationUseCase extends AuthenticatedUseCase<{
  params: DeleteInput;
  success: { deleted: boolean };
  failure: PlayNotFound | PlayAccessForbidden | AnnotationNotFound;
}> {
  private annotationsRepository: AnnotationsRepository;
  private userPlaysRepository: UserPlaysRepository;

  constructor(
    annotationsRepository: AnnotationsRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.annotationsRepository = annotationsRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(params: DeleteInput) {
    const scriptIdRes = await this.userPlaysRepository.getScriptIdForPermission({
      uri: params.uri,
      permission: "annotationsDelete",
    });
    if (scriptIdRes.isFailure()) return Result.failure(scriptIdRes.errorOrThrow());
    const deleted = await this.annotationsRepository.deleteById(
      scriptIdRes.dataOrThrow(),
      params.annotationId,
    );
    if (!deleted) return Result.failure(new AnnotationNotFound(params.annotationId));
    return Result.ok({ deleted: true });
  }
}
