import type { Provider } from "../../shared/provider.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { getMessageBroker } from "../../infra/message-broker.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { TtsRepository } from "./tts.repository.ts";
import { GetTtsProgressUseCase } from "./get-tts-progress.use-case.ts";
import { GetLineAudioUseCase } from "./get-line-audio.use-case.ts";
import { WorkerListPlayLinesUseCase } from "./worker-list-play-lines.use-case.ts";
import { WorkerGetExistingClipsUseCase } from "./worker-get-existing-clips.use-case.ts";
import { WorkerGetUploadUrlUseCase } from "./worker-get-upload-url.use-case.ts";
import { WorkerUpsertClipUseCase } from "./worker-upsert-clip.use-case.ts";
import { GetTtsPreferencesUseCase } from "./get-tts-preferences.use-case.ts";
import { SetTtsPreferencesUseCase } from "./set-tts-preferences.use-case.ts";

export const providers = {
  GetTtsProgressUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new GetTtsProgressUseCase(
        new TtsRepository(sql, userContextService),
        new UserPlaysRepository(sql, userContextService),
        userContextService,
        getMessageBroker(),
      );
    },
  } as Provider<GetTtsProgressUseCase>,
  GetLineAudioUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new GetLineAudioUseCase(
        new TtsRepository(sql, userContextService),
        new UserPlaysRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<GetLineAudioUseCase>,
  WorkerListPlayLinesUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new WorkerListPlayLinesUseCase(
        new TtsRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<WorkerListPlayLinesUseCase>,
  WorkerGetExistingClipsUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new WorkerGetExistingClipsUseCase(
        new TtsRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<WorkerGetExistingClipsUseCase>,
  WorkerGetUploadUrlUseCase: {
    instantiate({ req }) {
      return new WorkerGetUploadUrlUseCase(new UserContextService(req));
    },
  } as Provider<WorkerGetUploadUrlUseCase>,
  WorkerUpsertClipUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new WorkerUpsertClipUseCase(
        new TtsRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<WorkerUpsertClipUseCase>,
  GetTtsPreferencesUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new GetTtsPreferencesUseCase(
        new TtsRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<GetTtsPreferencesUseCase>,
  SetTtsPreferencesUseCase: {
    instantiate({ req, sql }) {
      const userContextService = new UserContextService(req);
      return new SetTtsPreferencesUseCase(
        new TtsRepository(sql, userContextService),
        userContextService,
      );
    },
  } as Provider<SetTtsPreferencesUseCase>,
};
