import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { MeetingNotFound, PlanningRepository } from "./planning.repository.ts";
import { MeetingWithParticipantsSchema } from "./planning.models.ts";

export const GetMeetingUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  id: z.uuidv4(),
});

export const GetMeetingUseCaseOutputSchema = z.object({
  meeting: MeetingWithParticipantsSchema,
});

type Input = z.infer<typeof GetMeetingUseCaseInputSchema>;
type Output = z.infer<typeof GetMeetingUseCaseOutputSchema>;

/**
 * Gets one meeting with its participants. Requires `planningRead` (#322).
 */
export class GetMeetingUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden | MeetingNotFound;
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
      permission: "planningRead",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.planningRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const meeting = await this.planningRepository.getMeeting(playId.dataOrThrow(), input.id);
    if (meeting.isFailure()) {
      return Result.failure(meeting.errorOrThrow());
    }
    return Result.ok({ meeting: meeting.dataOrThrow() });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
