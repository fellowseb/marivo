import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import {
  InvalidMeetingTimes,
  MeetingNotFound,
  type MeetingParticipantInput,
  type MeetingWriteFields,
  PlanningRepository,
} from "./planning.repository.ts";
import { MeetingTypeSchema, MeetingWithParticipantsSchema } from "./planning.models.ts";
import { MeetingParticipantInputSchema } from "./create-meeting.use-case.ts";

export const UpdateMeetingUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  id: z.uuidv4(),
  title: z.string().min(1).max(200).optional(),
  type: MeetingTypeSchema.optional(),
  startTs: z.coerce.date().optional(),
  endTs: z.coerce.date().optional(),
  location: z.string().max(200).optional(),
  description: z.string().max(5000).optional(),
  rrule: z.string().max(1000).nullable().optional(),
  scriptLineId: z.uuidv4().nullable().optional(),
  /** when present, replaces the whole participant list */
  participants: z.array(MeetingParticipantInputSchema).nullable().optional(),
});

export const UpdateMeetingUseCaseOutputSchema = z.object({
  meeting: MeetingWithParticipantsSchema,
});

type Input = z.infer<typeof UpdateMeetingUseCaseInputSchema>;
type Output = z.infer<typeof UpdateMeetingUseCaseOutputSchema>;

/**
 * Updates a meeting (all fields optional; participants replaced when given).
 * Requires `planningWrite` (#322).
 */
export class UpdateMeetingUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden | MeetingNotFound | InvalidMeetingTimes;
}> {
  constructor(
    planningRepository: PlanningRepository,
    userPlaysRepository: UserPlaysRepository,
    userContext: UserContextService,
  ) {
    super(userContext);
    this.planningRepository = planningRepository;
    this.userPlaysRepository = userPlaysRepository;
  }

  async execute(input: Input) {
    const permission = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "planningWrite",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.planningRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const current = await this.planningRepository.getMeeting(playId.dataOrThrow(), input.id);
    if (current.isFailure()) {
      return Result.failure(current.errorOrThrow());
    }
    const merged: MeetingWriteFields = {
      title: input.title ?? current.dataOrThrow().title,
      type: input.type ?? current.dataOrThrow().type,
      startTs: input.startTs ?? current.dataOrThrow().startTs,
      endTs: input.endTs ?? current.dataOrThrow().endTs,
      location: input.location ?? current.dataOrThrow().location,
      description: input.description ?? current.dataOrThrow().description,
      rrule: input.rrule !== undefined ? input.rrule : current.dataOrThrow().rrule,
      scriptLineId:
        input.scriptLineId !== undefined ? input.scriptLineId : current.dataOrThrow().scriptLineId,
    };
    if (merged.endTs <= merged.startTs) {
      return Result.failure(new InvalidMeetingTimes());
    }
    // undefined = don't touch; array = replace; null = clear all
    const participants: MeetingParticipantInput[] | null =
      input.participants === undefined
        ? null
        : (input.participants ?? []).map((p) => ({
            userId: p.userId,
            status: p.status ?? "invited",
          }));
    const meeting = await this.planningRepository.updateMeeting(
      playId.dataOrThrow(),
      input.id,
      merged,
      participants,
    );
    if (meeting.isFailure()) {
      return Result.failure(meeting.errorOrThrow());
    }
    return Result.ok({ meeting: meeting.dataOrThrow() });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
