import { publicProcedure, router } from "../../trpc.ts";
import { handleUseCase } from "../../shared/trpc-delivery.ts";
import { providers } from "./tts.providers.ts";
import {
  WorkerListPlayLinesUseCaseInputSchema,
  WorkerListPlayLinesUseCaseOutputSchema,
} from "./worker-list-play-lines.use-case.ts";
import {
  WorkerGetExistingClipsUseCaseInputSchema,
  WorkerGetExistingClipsUseCaseOutputSchema,
} from "./worker-get-existing-clips.use-case.ts";
import {
  WorkerGetUploadUrlUseCaseInputSchema,
  WorkerGetUploadUrlUseCaseOutputSchema,
} from "./worker-get-upload-url.use-case.ts";
import {
  WorkerUpsertClipUseCaseInputSchema,
  WorkerUpsertClipUseCaseOutputSchema,
} from "./worker-upsert-clip.use-case.ts";

/** Worker-facing routes (x-marivo-worker-api-key auth, mounted under /worker). */
export default router({
  listPlayLines: publicProcedure
    .input(WorkerListPlayLinesUseCaseInputSchema)
    .output(WorkerListPlayLinesUseCaseOutputSchema)
    .query(handleUseCase(providers.WorkerListPlayLinesUseCase)),
  getExistingClips: publicProcedure
    .input(WorkerGetExistingClipsUseCaseInputSchema)
    .output(WorkerGetExistingClipsUseCaseOutputSchema)
    .query(handleUseCase(providers.WorkerGetExistingClipsUseCase)),
  getUploadUrl: publicProcedure
    .input(WorkerGetUploadUrlUseCaseInputSchema)
    .output(WorkerGetUploadUrlUseCaseOutputSchema)
    .query(handleUseCase(providers.WorkerGetUploadUrlUseCase)),
  upsertClip: publicProcedure
    .input(WorkerUpsertClipUseCaseInputSchema)
    .output(WorkerUpsertClipUseCaseOutputSchema)
    .mutation(handleUseCase(providers.WorkerUpsertClipUseCase)),
});
