import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { PlanningRepository } from "./planning.repository.ts";
import { MeetingWithParticipantsSchema } from "./planning.models.ts";

export const ListMeetingsUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const ListMeetingsUseCaseOutputSchema = z.object({
  meetings: z.array(MeetingWithParticipantsSchema),
  canWrite: z.boolean(),
});

type Input = z.infer<typeof ListMeetingsUseCaseInputSchema>;
type Output = z.infer<typeof ListMeetingsUseCaseOutputSchema>;

/**
 * Lists all meetings of a play (chronological), with participants.
 * Requires `planningRead` (#322).
 */
export class ListMeetingsUseCase extends AuthenticatedUseCase<{
  params: Input;
  success: Output;
  failure: PlayNotFound | PlayAccessForbidden;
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
    const canWrite = await this.userPlaysRepository.checkPlayPermission({
      uri: input.uri,
      permission: "planningWrite",
    });
    const meetings = await this.planningRepository.listMeetings(playId.dataOrThrow());
    return Result.ok({ meetings, canWrite: canWrite.isOk() });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
