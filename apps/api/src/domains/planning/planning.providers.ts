import type { Provider } from "../../shared/provider.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { PlanningRepository } from "./planning.repository.ts";
import { ListMeetingsUseCase } from "./list-meetings.use-case.ts";
import { ListParticipantsUseCase } from "./list-participants.use-case.ts";
import { GetMeetingUseCase } from "./get-meeting.use-case.ts";
import { CreateMeetingUseCase } from "./create-meeting.use-case.ts";
import { UpdateMeetingUseCase } from "./update-meeting.use-case.ts";
import { DeleteMeetingUseCase } from "./delete-meeting.use-case.ts";

export const providers = {
  ListMeetingsUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new ListMeetingsUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<ListMeetingsUseCase>,
  ListParticipantsUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new ListParticipantsUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<ListParticipantsUseCase>,
  GetMeetingUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new GetMeetingUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<GetMeetingUseCase>,
  CreateMeetingUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new CreateMeetingUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<CreateMeetingUseCase>,
  UpdateMeetingUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new UpdateMeetingUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<UpdateMeetingUseCase>,
  DeleteMeetingUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new DeleteMeetingUseCase(
        new PlanningRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<DeleteMeetingUseCase>,
};
