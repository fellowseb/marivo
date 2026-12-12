import { type Provider } from "../../shared/provider.ts";
import { UserContextService } from "../../shared/use-case.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import { AnnotationsRepository } from "./annotations.repository.ts";
import {
  CreateAnnotationUseCase,
  DeleteAnnotationUseCase,
  ListAnnotationsUseCase,
} from "./annotations.use-cases.ts";

export const annotationsProviders = {
  ListAnnotationsUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new ListAnnotationsUseCase(
        new AnnotationsRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<ListAnnotationsUseCase>,
  CreateAnnotationUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new CreateAnnotationUseCase(
        new AnnotationsRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<CreateAnnotationUseCase>,
  DeleteAnnotationUseCase: {
    instantiate({ req, sql }) {
      const userService = new UserContextService(req);
      return new DeleteAnnotationUseCase(
        new AnnotationsRepository(sql, userService),
        new UserPlaysRepository(sql, userService),
        userService,
      );
    },
  } as Provider<DeleteAnnotationUseCase>,
};
