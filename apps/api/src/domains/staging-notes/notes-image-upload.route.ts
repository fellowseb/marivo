import type { Request, Response } from "express";
import { getDatabase } from "../../infra/db.ts";
import { getStorage } from "../../infra/storage.ts";
import { getLogger } from "../../infra/logger.ts";
import { AppError } from "../../shared/error.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { UploadNotesImageUseCase } from "./upload-notes-image.use-case.ts";

function appErrorHttpStatus(code: string): number {
  switch (code) {
    case "BAD_REQUEST":
      return 400;
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    default:
      return 500;
  }
}

/**
 * POST /notes-image?uri=<playUri>&fileName=<name>&contentType=<mime>
 * Body: raw image bytes.
 *
 * Binary upload route (not tRPC, so the body stays raw): the webapp uploads
 * notes-page images through the API because Garage's S3 API does not answer
 * CORS preflights, which a browser-direct presigned PUT would require.
 * Auth + CORS come from the middleware chain this route is mounted after.
 */
export async function notesImageUploadHandler(req: Request, res: Response): Promise<void> {
  try {
    const query = req.query as Record<string, string | undefined>;
    const userContext = new UserContextService(req);
    const result = await getDatabase().begin(async (sql) => {
      const useCase = new UploadNotesImageUseCase(
        new StagingNotesRepository(sql, userContext),
        new UserPlaysRepository(sql, userContext),
        getStorage(),
        userContext,
      );
      return useCase.execute({
        uri: query.uri ?? "",
        fileName: query.fileName ?? "image",
        contentType: query.contentType ?? "",
        data: req.body as Buffer,
      });
    });
    result.match({
      success: (data) => {
        res.status(200).json(data);
      },
      failure: (err) => {
        const status = err instanceof AppError ? appErrorHttpStatus(err.code) : 500;
        res.status(status).json({ message: String(err) });
      },
    });
  } catch (err) {
    getLogger().error({ err }, "notes image upload failed");
    res.status(500).json({ message: "Internal server error" });
  }
}
