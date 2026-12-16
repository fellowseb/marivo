import * as trpcExpress from "@trpc/server/adapters/express";
import express from "express";
import { clerkMiddleware } from "@clerk/express";
import { createContext, router } from "./trpc.ts";
import { deliveryMiddleware } from "./infra/delivery.middleware.ts";
import { appCors } from "./infra/cors.ts";
import { workerAuthMiddleware } from "./infra/worker-auth.middleware.ts";
import { getLogger } from "./infra/logger.ts";
import { checkDatabase, createHealthRouter } from "./infra/health.ts";
import { getMessageBroker } from "./infra/message-broker.ts";
import { getStorage } from "./infra/storage.ts";
import { userMiddleware } from "./domains/auth/user.middleware.ts";
import playsRoutes from "./domains/plays/plays.trpc-routes.ts";
import playsCollectionRoutes from "./domains/plays/plays-collection.trpc-routes.ts";
import playsWorkerRoutes from "./domains/plays/plays-worker.trpc-routes.ts";
import storageRoutes from "./domains/storage/storage.trpc-routes.ts";
import scriptRoutes from "./domains/script/script.trpc-routes.ts";
import annotationsRoutes from "./domains/script/annotations.trpc-routes.ts";
import userPreferencesRoutes from "./domains/user-preferences/user-preferences.trpc-routes.ts";
import blockingRoutes from "./domains/blocking/blocking.trpc-routes.ts";
import blockingCollectionRoutes from "./domains/blocking/blocking-collection.trpc-routes.ts";
import stagingNotesRoutes from "./domains/staging-notes/staging-notes.trpc-routes.ts";
import planningRoutes from "./domains/planning/planning.trpc-routes.ts";
import ttsRoutes from "./domains/tts/tts.trpc-routes.ts";
import ttsWorkerRoutes from "./domains/tts/tts-worker.trpc-routes.ts";
import { notesImageUploadHandler } from "./domains/staging-notes/notes-image-upload.route.ts";
import { MAX_NOTES_IMAGE_BYTES } from "./domains/staging-notes/upload-notes-image.use-case.ts";
import { ttsAudioHandler } from "./domains/tts/tts-audio.route.ts";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

const appRouter = router({
  plays: playsRoutes,
  playsCollection: playsCollectionRoutes,
  script: scriptRoutes,
  annotations: annotationsRoutes,
  userPreferences: userPreferencesRoutes,
  blocking: blockingRoutes,
  blockingCollection: blockingCollectionRoutes,
  stagingNotes: stagingNotesRoutes,
  planning: planningRoutes,
  tts: ttsRoutes,
});

const workerRouter = router({
  plays: playsWorkerRoutes,
  playsCollection: playsCollectionRoutes,
  storage: storageRoutes,
  tts: ttsWorkerRoutes,
});

export type AppRouter = typeof appRouter;
export type AppRouterInput = inferRouterInputs<AppRouter>;
export type AppRouterOutput = inferRouterOutputs<AppRouter>;

export default function trpcServer(): express.Application {
  const app = express();
  app.use(
    createHealthRouter({
      checkDb: checkDatabase,
      checkRedis: () => getMessageBroker().ping(),
      checkStorage: () => getStorage().ping(),
    }),
  );
  app.use(
    "/worker",
    // Read requestId from request header
    deliveryMiddleware(),
    // Authenticate worker using shared API key
    workerAuthMiddleware(),
    // Enable CORS for allowlisted origins only
    appCors(),
    // Application TRPC routes
    trpcExpress.createExpressMiddleware({
      router: workerRouter,
      createContext,
      onError: (opts) => {
        const { error, type, path } = opts;
        getLogger().error({ err: error, type, path }, "tRPC error");
      },
    }),
  );
  app.use(
    // Read requestId from request header
    deliveryMiddleware(),
  );
  // Enable CORS for allowlisted origins only
  app.use(appCors());
  // Handle Clerk auth
  app.use(clerkMiddleware());
  // Attach user-related properties to the request
  app.use(userMiddleware());
  // Binary upload route for staging-notes page images (raw body, not tRPC —
  // Garage's S3 API has no CORS, so browsers cannot PUT presigned urls)
  app.post(
    "/notes-image",
    express.raw({ type: () => true, limit: MAX_NOTES_IMAGE_BYTES + 1024 * 1024 }),
    (req, res) => void notesImageUploadHandler(req, res),
  );
  // TTS clip playback route: the webapp streams mp3s through the API
  // (Garage presigned urls are internal-host + CORS-less, #326)
  app.get("/tts-audio", (req, res) => void ttsAudioHandler(req, res));
  // Application TRPC routes
  app.use(
    trpcExpress.createExpressMiddleware({
      router: appRouter,
      createContext,
      onError: (opts) => {
        const { error, type, path } = opts;
        getLogger().error({ err: error, type, path }, "tRPC error");
      },
    }),
  );
  return app;
}
