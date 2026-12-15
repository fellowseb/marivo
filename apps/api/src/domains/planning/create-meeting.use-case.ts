import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import {
  InvalidMeetingTimes,
  type MeetingParticipantInput,
  PlanningRepository,
} from "./planning.repository.ts";
import {
  MeetingParticipantStatusSchema,
  MeetingTypeSchema,
  MeetingWithParticipantsSchema,
} from "./planning.models.ts";

export const MeetingParticipantInputSchema = z.object({
  userId: z.number(),
  status: MeetingParticipantStatusSchema.optional(),
});

export const CreateMeetingUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  title: z.string().min(1).max(200),
  type: MeetingTypeSchema.optional(),
  startTs: z.coerce.date(),
  endTs: z.coerce.date(),
  location: z.string().max(200).optional(),
  description: z.string().max(5000).optional(),
  rrule: z.string().max(1000).nullable().optional(),
  scriptLineId: z.uuidv4().nullable().optional(),
  participants: z.array(MeetingParticipantInputSchema).optional(),
});

export const CreateMeetingUseCaseOutputSchema = z.object({
  meeting: MeetingWithParticipantsSchema,
});

type Input = z.infer<typeof CreateMeetingUseCaseInputSchema>;
type Output = z.infer<typeof CreateMeetingUseCaseOutputSchema>;

/**
 * Creates a meeting (rehearsal, ...) with its participants.
 * Requires `planningWrite` (#322).
 */
export class CreateMeetingUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden | InvalidMeetingTimes;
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
    if (input.endTs <= input.startTs) {
      return Result.failure(new InvalidMeetingTimes());
    }
    const playId = await this.planningRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const participants: MeetingParticipantInput[] = (input.participants ?? []).map((p) => ({
      userId: p.userId,
      status: p.status ?? "invited",
    }));
    const meeting = await this.planningRepository.createMeeting(
      playId.dataOrThrow(),
      {
        title: input.title,
        type: input.type ?? "meeting",
        startTs: input.startTs,
        endTs: input.endTs,
        location: input.location ?? "",
        description: input.description ?? "",
        rrule: input.rrule ?? null,
        scriptLineId: input.scriptLineId ?? null,
      },
      participants,
    );
    return Result.ok({ meeting });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
