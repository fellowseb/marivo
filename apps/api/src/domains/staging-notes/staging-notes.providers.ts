import type { Provider } from "../../shared/provider.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { ListNotesPagesUseCase } from "./list-notes-pages.use-case.ts";
import { GetNotesPageUseCase } from "./get-notes-page.use-case.ts";
import { SaveNotesPageContentUseCase } from "./save-notes-page-content.use-case.ts";
import { CreateNotesPageUseCase } from "./create-notes-page.use-case.ts";
import { UpdateNotesPageUseCase } from "./update-notes-page.use-case.ts";
import { DeleteNotesPageUseCase } from "./delete-notes-page.use-case.ts";
import { GetNotesImageUploadUrlUseCase } from "./get-notes-image-upload-url.use-case.ts";
import { getStorage } from "../../infra/storage.ts";

export const providers = {
  ListNotesPagesUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new ListNotesPagesUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<ListNotesPagesUseCase>,
  GetNotesPageUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new GetNotesPageUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<GetNotesPageUseCase>,
  SaveNotesPageContentUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new SaveNotesPageContentUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<SaveNotesPageContentUseCase>,
  CreateNotesPageUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new CreateNotesPageUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<CreateNotesPageUseCase>,
  UpdateNotesPageUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new UpdateNotesPageUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<UpdateNotesPageUseCase>,
  DeleteNotesPageUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new DeleteNotesPageUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<DeleteNotesPageUseCase>,
  GetNotesImageUploadUrlUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new GetNotesImageUploadUrlUseCase(
        new StagingNotesRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        getStorage(),
        userService,
      );
    },
  } as Provider<GetNotesImageUploadUrlUseCase>,
};
