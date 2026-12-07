import z from "zod";
import { SHORTCUT_ACTIONS } from "@marivo/utils";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { ShortcutBindingSchema } from "./shortcut-binding.schema.ts";
import type { UserPreferencesRepository } from "./user-preferences.repository.ts";
import { UserNotFound } from "./user-preferences.repository.ts";

export const GetUserShortcutsUseCaseOutputSchema = z.object({
  shortcuts: z.record(z.enum(SHORTCUT_ACTIONS), ShortcutBindingSchema),
});

type GetUserShortcutsUseCaseOutput = z.infer<typeof GetUserShortcutsUseCaseOutputSchema>;

export class GetUserShortcutsUseCase extends AuthenticatedUseCase<{
  params: undefined;
  success: GetUserShortcutsUseCaseOutput;
  failure: UserNotFound;
}> {
  constructor(repository: UserPreferencesRepository, userContextService: UserContextService) {
    super(userContextService);
    this.repository = repository;
  }

  async execute() {
    const result = await this.repository.getShortcuts();
    if (result.isFailure()) {
      return Result.failure(result.errorOrThrow());
    }
    return Result.ok({ shortcuts: result.dataOrThrow() });
  }

  private repository: UserPreferencesRepository;
}
