import type { Request, Response } from "express";
import { getDatabase } from "../../infra/db.ts";
import { getStorage } from "../../infra/storage.ts";
import { getLogger } from "../../infra/logger.ts";
import { AppError, appErrorToHttpStatus } from "../../shared/error.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import {
  StreamLineAudioUseCase,
  StreamLineAudioUseCaseInputSchema,
} from "./stream-line-audio.use-case.ts";

/**
 * GET /tts-audio?uri=<playUri>&lineId=<uuid>
 *
 * Streams the line's ready TTS mp3 through the API. The webapp plays this url
 * (same origin / CORS-allowed) instead of a presigned Garage url, because
 * the signed host is the internal one and Garage answers no CORS preflight —
 * which a Web Audio MediaElementSource (waveform analyser) requires (#326).
 * 404 when no clip is ready: the client falls back to device speech.
 * Auth + CORS come from the middleware chain this route is mounted after.
 */
export async function ttsAudioHandler(req: Request, res: Response): Promise<void> {
  try {
    const query = req.query as Record<string, string | undefined>;
    const parsed = StreamLineAudioUseCaseInputSchema.safeParse({
      uri: query.uri ?? "",
      lineId: query.lineId ?? "",
      announce: query.announce === "1" ? true : undefined,
    });
    if (!parsed.success) {
      res.status(400).json({ message: "invalid uri or lineId" });
      return;
    }
    const userContext = new UserContextService(req);
    const result = await getDatabase().begin(async (sql) => {
      const useCase = new StreamLineAudioUseCase(
        new TtsRepository(sql, userContext),
        new UserPlaysRepository(sql, userContext),
        getStorage(),
        userContext,
      );
      return useCase.execute(parsed.data);
    });
    result.match({
      success: (data) => {
        // clip keys are content-hashed (text hash in the key): immutable
        res
          .status(200)
          .set("Content-Type", data.contentType)
          .set("Cache-Control", "public, max-age=31536000, immutable")
          .send(data.audio);
      },
      failure: (err) => {
        const status = err instanceof AppError ? appErrorToHttpStatus(err) : 500;
        res.status(status).json({ message: String(err) });
      },
    });
  } catch (err) {
    getLogger().error({ err }, "tts audio stream failed");
    res.status(500).json({ message: "Internal server error" });
  }
}
