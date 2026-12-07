import z from "zod";
import { octetInputParser } from "@trpc/server/http";
import { publicProcedure, router } from "../../trpc.ts";
import { appErrorToTrpcError, handleUseCase } from "../../shared/trpc-delivery.ts";
import type { Provider } from "../../shared/provider.ts";
import { getDatabase } from "../../infra/db.ts";
import { providers, ResourceAccessAuth } from "./plays.providers.ts";
import { GetAllPlaysUseCaseOutputSchema } from "./get-all-plays.use-case.ts";
import { RespondToInviteUseCaseInputSchema } from "./respond-to-invite.use-case.ts";
import {
  CreatePlayUseCaseInputSchema,
  CreatePlayUseCaseOutputSchema,
} from "./create-play.use-case.ts";
import { DeletePlayUseCaseInputSchema } from "./delete-play.use-case.ts";
import {
  PlayDetailsUseCaseInputSchema,
  PlayDetailsUseCaseOutputSchema,
} from "./play-details.use-case.ts";
import {
  InitImportScriptUseCaseInputSchema,
  InitImportScriptUseCaseOutputSchema,
} from "./init-import-script.use-case.ts";
import {
  ImportScriptStatusUseCaseInputSchema,
  ImportScriptStatusUseCaseOutputSchema,
} from "./import-script-status.use-case.ts";
import {
  CreatePlayFromImportUseCaseInputSchema,
  CreatePlayFromImportUseCaseOutputSchema,
} from "./create-play-from-import.use-case.ts";
import {
  CreatePlayFromCollectionUseCaseInputSchema,
  CreatePlayFromCollectionUseCaseOutputSchema,
} from "./create-play-from-collection.use-case.ts";
import { GetAllScriptImportsUseCaseOutputSchema } from "./get-all-script-imports.use-case.ts";
import { DeleteScriptImportUseCaseInputSchema } from "./delete-script-import.use-case.ts";
import {
  RetryScriptImportUseCaseInputSchema,
  RetryScriptImportUseCaseOutputSchema,
} from "./retry-script-import.use-case.ts";
import {
  SetParticipantRoleUseCaseInputSchema,
  SetParticipantRoleUseCaseOutputSchema,
} from "./set-participant-role.use-case.ts";
import {
  AddPlayRoleUseCaseInputSchema,
  AddPlayRoleUseCaseOutputSchema,
  RemovePlayRoleUseCaseInputSchema,
  RemovePlayRoleUseCaseOutputSchema,
  UpdatePlayRolePermissionsUseCaseInputSchema,
  UpdatePlayRolePermissionsUseCaseOutputSchema,
} from "./play-roles.use-case.ts";

function resourceAuth<T>(provider: Provider<ResourceAccessAuth<T>>) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async ({ ctx, input, next }: any) => {
    await getDatabase().begin(async (sql) => {
      const authChecker = provider.instantiate({ req: ctx.req, sql });
      const res = await authChecker.authorize({ ctx, input });
      if (res.isFailure()) {
        const err = res.errorOrThrow();
        throw appErrorToTrpcError(err);
      }
    });
    return next();
  };
}

export default router({
  list: publicProcedure
    .input(z.undefined())
    .output(GetAllPlaysUseCaseOutputSchema)
    .query(handleUseCase(providers.GetAllPlaysUseCase)),
  respondToInvite: publicProcedure
    .input(RespondToInviteUseCaseInputSchema)
    .output(z.undefined())
    .mutation(handleUseCase(providers.RespondToInviteUseCase)),
  create: publicProcedure
    .input(CreatePlayUseCaseInputSchema)
    .output(CreatePlayUseCaseOutputSchema)
    .mutation(handleUseCase(providers.CreatePlayUseCase)),
  delete: publicProcedure
    .input(DeletePlayUseCaseInputSchema)
    .output(z.undefined())
    .mutation(handleUseCase(providers.DeletePlayUseCase)),
  createFromImport: publicProcedure
    .input(CreatePlayFromImportUseCaseInputSchema)
    .output(CreatePlayFromImportUseCaseOutputSchema)
    .mutation(handleUseCase(providers.CreatePlayFromImportUseCase)),
  createFromCollection: publicProcedure
    .input(CreatePlayFromCollectionUseCaseInputSchema)
    .output(CreatePlayFromCollectionUseCaseOutputSchema)
    .mutation(handleUseCase(providers.CreatePlayFromCollectionUseCase)),
  playDetails: publicProcedure
    .input(PlayDetailsUseCaseInputSchema)
    .use(resourceAuth(providers.PlayAccessChecker))
    .output(PlayDetailsUseCaseOutputSchema)
    .query(handleUseCase(providers.PlayDetailsUseCase)),
  setParticipantRole: publicProcedure
    .input(SetParticipantRoleUseCaseInputSchema)
    .use(resourceAuth(providers.PlaySettingsWriteChecker))
    .output(SetParticipantRoleUseCaseOutputSchema)
    .mutation(handleUseCase(providers.SetParticipantRoleUseCase)),
  addRole: publicProcedure
    .input(AddPlayRoleUseCaseInputSchema)
    .use(resourceAuth(providers.PlaySettingsWriteChecker))
    .output(AddPlayRoleUseCaseOutputSchema)
    .mutation(handleUseCase(providers.AddPlayRoleUseCase)),
  removeRole: publicProcedure
    .input(RemovePlayRoleUseCaseInputSchema)
    .use(resourceAuth(providers.PlaySettingsWriteChecker))
    .output(RemovePlayRoleUseCaseOutputSchema)
    .mutation(handleUseCase(providers.RemovePlayRoleUseCase)),
  updateRolePermissions: publicProcedure
    .input(UpdatePlayRolePermissionsUseCaseInputSchema)
    .use(resourceAuth(providers.PlaySettingsWriteChecker))
    .output(UpdatePlayRolePermissionsUseCaseOutputSchema)
    .mutation(handleUseCase(providers.UpdatePlayRolePermissionsUseCase)),
  initImportScript: publicProcedure
    .input(InitImportScriptUseCaseInputSchema)
    .output(InitImportScriptUseCaseOutputSchema)
    .mutation(handleUseCase(providers.InitImportScriptUseCase)),
  uploadFileForScriptImport: publicProcedure
    .input(octetInputParser)
    .mutation(handleUseCase(providers.UploadFileForScriptImportUseCase)),
  importScriptStatus: publicProcedure
    .input(ImportScriptStatusUseCaseInputSchema)
    .output(ImportScriptStatusUseCaseOutputSchema)
    .query(handleUseCase(providers.ImportScriptStatusUseCase)),
  allScriptImports: publicProcedure
    .input(z.undefined())
    .output(GetAllScriptImportsUseCaseOutputSchema)
    .query(handleUseCase(providers.GetAllScriptImportsUseCase)),
  deleteScriptImport: publicProcedure
    .input(DeleteScriptImportUseCaseInputSchema)
    .mutation(handleUseCase(providers.DeleteScriptImportUseCase)),
  retryScriptImport: publicProcedure
    .input(RetryScriptImportUseCaseInputSchema)
    .output(RetryScriptImportUseCaseOutputSchema)
    .mutation(handleUseCase(providers.RetryScriptImportUseCase)),
});
