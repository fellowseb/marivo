import type { Request } from "express";
import { Result } from "@marivo/utils";
import { AppError } from "../../shared/error.ts";
import type { Provider } from "../../shared/provider.ts";
import { UserContextService } from "../../shared/use-case.ts";
import CreatePlayUseCase from "./create-play.use-case.ts";
import { DeletePlayUseCase } from "./delete-play.use-case.ts";
import { GetAllPlaysUseCase } from "./get-all-plays.use-case.ts";
import { RespondToInviteUseCase } from "./respond-to-invite.use-case.ts";
import { UserInvitesRepository } from "./user-invites.repository.ts";
import { UserPlaysRepository } from "./user-plays.repository.ts";
import { PlayDetailsUseCase } from "./play-details.use-case.ts";
import InitImportScriptUseCase from "./init-import-script.use-case.ts";
import { ImportScriptStatusUseCase } from "./import-script-status.use-case.ts";
import { UploadFileForScriptImportUseCase } from "./upload-file-for-script-import.use-case.ts";
import { ScriptImportsRepository } from "./script-imports.repository.ts";
import { getStorage } from "../../infra/storage.ts";
import { getMessageBroker } from "../../infra/message-broker.ts";
import { ScriptRepository } from "../script/script.repository.ts";
import { StagingNotesRepository } from "../staging-notes/staging-notes.repository.ts";
import { SetScriptImportResultUseCase } from "./set-script-import-result.use-case.ts";
import { SetScriptImportProgressUseCase } from "./set-script-import-progress.use-case.ts";
import CreatePlayFromImportUseCase from "./create-play-from-import.use-case.ts";
import CreatePlayFromCollectionUseCase from "./create-play-from-collection.use-case.ts";
import { GetAllScriptImportsUseCase } from "./get-all-script-imports.use-case.ts";
import { DeleteScriptImportUseCase } from "./delete-script-import.use-case.ts";
import { RetryScriptImportUseCase } from "./retry-script-import.use-case.ts";
import { SetParticipantRoleUseCase } from "./set-participant-role.use-case.ts";
import {
  AddPlayRoleUseCase,
  RemovePlayRoleUseCase,
  UpdatePlayRolePermissionsUseCase,
} from "./play-roles.use-case.ts";
import { PlaysCollectionRepository } from "./plays-collection.repository.ts";

export abstract class ResourceAccessAuth<TInput> {
  abstract authorize(params: {
    ctx: { request: Request };
    input: TInput;
  }): Promise<Result<undefined, AppError>>;
}

class PlayAccessForbidden extends AppError {
  constructor() {
    super("Forbidden play access", "FORBIDDEN");
  }
}

class PlayAccessChecker extends ResourceAccessAuth<{
  uri: string;
}> {
  constructor(playRepository: UserPlaysRepository) {
    super();
    this.playRepository = playRepository;
  }

  async authorize(params: {
    input: { uri: string };
  }): Promise<Result<undefined, PlayAccessForbidden>> {
    return await this.playRepository.checkPlayAccess({
      uri: params.input.uri,
    });
  }

  private playRepository: UserPlaysRepository;
}

/** Requires the settingsWrite permission on the play (owner bypasses). */
class PlaySettingsWriteChecker extends ResourceAccessAuth<{
  uri: string;
}> {
  constructor(playRepository: UserPlaysRepository) {
    super();
    this.playRepository = playRepository;
  }

  async authorize(params: {
    input: { uri: string };
  }): Promise<Result<undefined, PlayAccessForbidden>> {
    const res = await this.playRepository.checkPlayPermission({
      uri: params.input.uri,
      permission: "settingsWrite",
    });
    if (res.isFailure()) {
      return Result.failure(new PlayAccessForbidden());
    }
    return Result.ok(undefined);
  }

  private playRepository: UserPlaysRepository;
}

export const providers = {
  GetAllPlaysUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      const invitesRepository = new UserInvitesRepository(sql, userContextService);
      return new GetAllPlaysUseCase(playsRepository, invitesRepository, userContextService);
    },
  } as Provider<GetAllPlaysUseCase>,
  RespondToInviteUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      const invitesRepository = new UserInvitesRepository(sql, userContextService);
      return new RespondToInviteUseCase(userContextService, playsRepository, invitesRepository);
    },
  } as Provider<RespondToInviteUseCase>,
  CreatePlayUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptRepository = new ScriptRepository(sql, userContextService);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      const notesRepository = new StagingNotesRepository(sql, userContextService);
      return new CreatePlayUseCase(
        scriptRepository,
        playsRepository,
        notesRepository,
        userContextService,
      );
    },
  } as Provider<CreatePlayUseCase>,
  DeletePlayUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new DeletePlayUseCase(userContextService, playsRepository);
    },
  } as Provider<DeletePlayUseCase>,
  PlayDetailsUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new PlayDetailsUseCase(playsRepository, userContextService);
    },
  } as Provider<PlayDetailsUseCase>,
  PlayAccessChecker: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new PlayAccessChecker(playsRepository);
    },
  } as Provider<PlayAccessChecker>,
  PlaySettingsWriteChecker: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new PlaySettingsWriteChecker(playsRepository);
    },
  } as Provider<PlaySettingsWriteChecker>,
  SetParticipantRoleUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new SetParticipantRoleUseCase(playsRepository, userContextService);
    },
  } as Provider<SetParticipantRoleUseCase>,
  AddPlayRoleUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new AddPlayRoleUseCase(playsRepository, userContextService);
    },
  } as Provider<AddPlayRoleUseCase>,
  RemovePlayRoleUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new RemovePlayRoleUseCase(playsRepository, userContextService);
    },
  } as Provider<RemovePlayRoleUseCase>,
  UpdatePlayRolePermissionsUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      return new UpdatePlayRolePermissionsUseCase(playsRepository, userContextService);
    },
  } as Provider<UpdatePlayRolePermissionsUseCase>,
  InitImportScriptUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new InitImportScriptUseCase(scriptImportsRepository, userContextService);
    },
  } as Provider<InitImportScriptUseCase>,
  UploadFileForScriptImportUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new UploadFileForScriptImportUseCase(
        userContextService,
        scriptImportsRepository,
        getStorage(),
        getMessageBroker(),
      );
    },
  } as Provider<UploadFileForScriptImportUseCase>,
  ImportScriptStatusUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new ImportScriptStatusUseCase(userContextService, scriptImportsRepository);
    },
  } as Provider<ImportScriptStatusUseCase>,
  SetScriptImportResultUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      const scriptRepository = new ScriptRepository(sql, userContextService);
      const playsCollectionRepository = new PlaysCollectionRepository(sql, userContextService);
      return new SetScriptImportResultUseCase(
        userContextService,
        scriptImportsRepository,
        scriptRepository,
        playsCollectionRepository,
        getStorage(),
      );
    },
  } as Provider<SetScriptImportResultUseCase>,
  SetScriptImportProgressUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new SetScriptImportProgressUseCase(userContextService, scriptImportsRepository);
    },
  } as Provider<SetScriptImportProgressUseCase>,
  CreatePlayFromImportUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      const scriptRepository = new ScriptRepository(sql, userContextService);
      return new CreatePlayFromImportUseCase(
        playsRepository,
        scriptImportsRepository,
        scriptRepository,
        new StagingNotesRepository(sql, userContextService),
        userContextService,
        getMessageBroker(),
      );
    },
  } as Provider<CreatePlayFromImportUseCase>,
  CreatePlayFromCollectionUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const playsRepository = new UserPlaysRepository(sql, userContextService);
      const collectionRepository = new PlaysCollectionRepository(sql, userContextService);
      const scriptRepository = new ScriptRepository(sql, userContextService);
      return new CreatePlayFromCollectionUseCase(
        playsRepository,
        collectionRepository,
        scriptRepository,
        new StagingNotesRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<CreatePlayFromCollectionUseCase>,
  GetAllScriptImportsUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new GetAllScriptImportsUseCase(userContextService, scriptImportsRepository);
    },
  } as Provider<GetAllScriptImportsUseCase>,
  DeleteScriptImportUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new DeleteScriptImportUseCase(userContextService, scriptImportsRepository);
    },
  } as Provider<DeleteScriptImportUseCase>,
  RetryScriptImportUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      const scriptImportsRepository = new ScriptImportsRepository(sql, userContextService);
      return new RetryScriptImportUseCase(
        userContextService,
        scriptImportsRepository,
        getMessageBroker(),
      );
    },
  } as Provider<RetryScriptImportUseCase>,
};
