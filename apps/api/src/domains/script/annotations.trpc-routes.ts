import { publicProcedure, router } from "../../trpc.ts";
import { handleUseCase } from "../../shared/trpc-delivery.ts";
import { requirePlayPermission } from "../plays/play-permission.middleware.ts";
import { annotationsProviders } from "./annotations.providers.ts";
import {
  CreateAnnotationUseCaseInputSchema,
  CreateAnnotationUseCaseOutputSchema,
  DeleteAnnotationUseCaseInputSchema,
  DeleteAnnotationUseCaseOutputSchema,
  ListAnnotationsUseCaseInputSchema,
  ListAnnotationsUseCaseOutputSchema,
} from "./annotations.use-cases.ts";

/**
 * Inline script annotations (#310). Server-side play-scoped permission
 * enforcement: annotationsRead for list, annotationsWrite for create,
 * annotationsDelete for delete.
 */
export default router({
  list: publicProcedure
    .input(ListAnnotationsUseCaseInputSchema)
    .use(requirePlayPermission("annotationsRead"))
    .output(ListAnnotationsUseCaseOutputSchema)
    .query(handleUseCase(annotationsProviders.ListAnnotationsUseCase)),
  create: publicProcedure
    .input(CreateAnnotationUseCaseInputSchema)
    .use(requirePlayPermission("annotationsWrite"))
    .output(CreateAnnotationUseCaseOutputSchema)
    .mutation(handleUseCase(annotationsProviders.CreateAnnotationUseCase)),
  delete: publicProcedure
    .input(DeleteAnnotationUseCaseInputSchema)
    .use(requirePlayPermission("annotationsDelete"))
    .output(DeleteAnnotationUseCaseOutputSchema)
    .mutation(handleUseCase(annotationsProviders.DeleteAnnotationUseCase)),
});
