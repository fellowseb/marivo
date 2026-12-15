import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { MeetingNotFound, PlanningRepository } from "./planning.repository.ts";

export const DeleteMeetingUseCaseInputSchema = z.object({
  uri: z.string().max(36),
  id: z.uuidv4(),
});

export const DeleteMeetingUseCaseOutputSchema = z.object({
  deletedId: z.uuidv4(),
});

type Input = z.infer<typeof DeleteMeetingUseCaseInputSchema>;
type Output = z.infer<typeof DeleteMeetingUseCaseOutputSchema>;

/**
 * Deletes a meeting (participants cascade). Requires `planningWrite` (#322).
 */
export class DeleteMeetingUseCase extends AuthenticatedUseCase<{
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
      permission: "planningWrite",
    });
    if (permission.isFailure()) {
      return Result.failure(permission.errorOrThrow());
    }
    const playId = await this.planningRepository.getPlayIdByUri(input.uri);
    if (playId.isFailure()) {
      return Result.failure(playId.errorOrThrow());
    }
    const deleted = await this.planningRepository.deleteMeeting(playId.dataOrThrow(), input.id);
    if (deleted.isFailure()) {
      return Result.failure(deleted.errorOrThrow());
    }
    return Result.ok({ deletedId: deleted.dataOrThrow() });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
