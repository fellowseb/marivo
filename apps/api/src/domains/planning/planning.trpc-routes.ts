import { publicProcedure, router } from "../../trpc.ts";
import { handleUseCase } from "../../shared/trpc-delivery.ts";
import { requirePlayPermission } from "../plays/play-permission.middleware.ts";
import { providers } from "./planning.providers.ts";
import {
  ListMeetingsUseCaseInputSchema,
  ListMeetingsUseCaseOutputSchema,
} from "./list-meetings.use-case.ts";
import {
  ListParticipantsUseCaseInputSchema,
  ListParticipantsUseCaseOutputSchema,
} from "./list-participants.use-case.ts";
import {
  GetMeetingUseCaseInputSchema,
  GetMeetingUseCaseOutputSchema,
} from "./get-meeting.use-case.ts";
import {
  CreateMeetingUseCaseInputSchema,
  CreateMeetingUseCaseOutputSchema,
} from "./create-meeting.use-case.ts";
import {
  UpdateMeetingUseCaseInputSchema,
  UpdateMeetingUseCaseOutputSchema,
} from "./update-meeting.use-case.ts";
import {
  DeleteMeetingUseCaseInputSchema,
  DeleteMeetingUseCaseOutputSchema,
} from "./delete-meeting.use-case.ts";

export default router({
  listMeetings: publicProcedure
    .input(ListMeetingsUseCaseInputSchema)
    .use(requirePlayPermission("planningRead"))
    .output(ListMeetingsUseCaseOutputSchema)
    .query(handleUseCase(providers.ListMeetingsUseCase)),
  listParticipants: publicProcedure
    .input(ListParticipantsUseCaseInputSchema)
    .use(requirePlayPermission("planningRead"))
    .output(ListParticipantsUseCaseOutputSchema)
    .query(handleUseCase(providers.ListParticipantsUseCase)),
  getMeeting: publicProcedure
    .input(GetMeetingUseCaseInputSchema)
    .use(requirePlayPermission("planningRead"))
    .output(GetMeetingUseCaseOutputSchema)
    .query(handleUseCase(providers.GetMeetingUseCase)),
  createMeeting: publicProcedure
    .input(CreateMeetingUseCaseInputSchema)
    .use(requirePlayPermission("planningWrite"))
    .output(CreateMeetingUseCaseOutputSchema)
    .mutation(handleUseCase(providers.CreateMeetingUseCase)),
  updateMeeting: publicProcedure
    .input(UpdateMeetingUseCaseInputSchema)
    .use(requirePlayPermission("planningWrite"))
    .output(UpdateMeetingUseCaseOutputSchema)
    .mutation(handleUseCase(providers.UpdateMeetingUseCase)),
  deleteMeeting: publicProcedure
    .input(DeleteMeetingUseCaseInputSchema)
    .use(requirePlayPermission("planningWrite"))
    .output(DeleteMeetingUseCaseOutputSchema)
    .mutation(handleUseCase(providers.DeleteMeetingUseCase)),
});
