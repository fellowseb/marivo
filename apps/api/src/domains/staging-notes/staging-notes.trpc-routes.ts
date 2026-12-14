import { publicProcedure, router } from "../../trpc.ts";
import { handleUseCase } from "../../shared/trpc-delivery.ts";
import { requirePlayPermission } from "../plays/play-permission.middleware.ts";
import { providers } from "./staging-notes.providers.ts";
import {
  ListNotesPagesUseCaseInputSchema,
  ListNotesPagesUseCaseOutputSchema,
} from "./list-notes-pages.use-case.ts";
import {
  GetNotesPageUseCaseInputSchema,
  GetNotesPageUseCaseOutputSchema,
} from "./get-notes-page.use-case.ts";
import {
  SaveNotesPageContentUseCaseInputSchema,
  SaveNotesPageContentUseCaseOutputSchema,
} from "./save-notes-page-content.use-case.ts";
import {
  CreateNotesPageUseCaseInputSchema,
  CreateNotesPageUseCaseOutputSchema,
} from "./create-notes-page.use-case.ts";
import {
  UpdateNotesPageUseCaseInputSchema,
  UpdateNotesPageUseCaseOutputSchema,
} from "./update-notes-page.use-case.ts";
import {
  DeleteNotesPageUseCaseInputSchema,
  DeleteNotesPageUseCaseOutputSchema,
} from "./delete-notes-page.use-case.ts";
import {
  GetNotesImageUploadUrlUseCaseInputSchema,
  GetNotesImageUploadUrlUseCaseOutputSchema,
} from "./get-notes-image-upload-url.use-case.ts";

export default router({
  listPages: publicProcedure
    .input(ListNotesPagesUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesRead"))
    .output(ListNotesPagesUseCaseOutputSchema)
    .query(handleUseCase(providers.ListNotesPagesUseCase)),
  getPage: publicProcedure
    .input(GetNotesPageUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesRead"))
    .output(GetNotesPageUseCaseOutputSchema)
    .query(handleUseCase(providers.GetNotesPageUseCase)),
  savePageContent: publicProcedure
    .input(SaveNotesPageContentUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesWrite"))
    .output(SaveNotesPageContentUseCaseOutputSchema)
    .mutation(handleUseCase(providers.SaveNotesPageContentUseCase)),
  createPage: publicProcedure
    .input(CreateNotesPageUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesAdmin"))
    .output(CreateNotesPageUseCaseOutputSchema)
    .mutation(handleUseCase(providers.CreateNotesPageUseCase)),
  updatePage: publicProcedure
    .input(UpdateNotesPageUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesAdmin"))
    .output(UpdateNotesPageUseCaseOutputSchema)
    .mutation(handleUseCase(providers.UpdateNotesPageUseCase)),
  deletePage: publicProcedure
    .input(DeleteNotesPageUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesAdmin"))
    .output(DeleteNotesPageUseCaseOutputSchema)
    .mutation(handleUseCase(providers.DeleteNotesPageUseCase)),
  getImageUploadUrl: publicProcedure
    .input(GetNotesImageUploadUrlUseCaseInputSchema)
    .use(requirePlayPermission("stagingNotesWrite"))
    .output(GetNotesImageUploadUrlUseCaseOutputSchema)
    .mutation(handleUseCase(providers.GetNotesImageUploadUrlUseCase)),
});
