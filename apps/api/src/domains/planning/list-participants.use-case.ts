import z from "zod";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import type { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlayAccessForbidden, PlayNotFound } from "../plays/user-plays.repository.ts";
import { PlanningRepository } from "./planning.repository.ts";

export const PlanningParticipantSchema = z.object({
  userId: z.number(),
  username: z.string(),
  fullName: z.string(),
  role: z.string(),
});

export const ListParticipantsUseCaseInputSchema = z.object({
  uri: z.string().max(36),
});

export const ListParticipantsUseCaseOutputSchema = z.object({
  participants: z.array(PlanningParticipantSchema),
});

type Input = z.infer<typeof ListParticipantsUseCaseInputSchema>;
type Output = z.infer<typeof ListParticipantsUseCaseOutputSchema>;

/**
 * Lists the play's participants (owner + users_in_plays) with their user id,
 * for the meeting participant picker. Requires `planningRead` (#322).
 */
export class ListParticipantsUseCase extends AuthenticatedUseCase<{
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
    const participants = await this.planningRepository.listParticipants(playId.dataOrThrow());
    return Result.ok({ participants });
  }

  private planningRepository: PlanningRepository;
  private userPlaysRepository: UserPlaysRepository;
}
