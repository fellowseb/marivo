import z from "zod";
import { SHORTCUT_ACTIONS, parseShortcuts, type ShortcutsMap } from "@marivo/utils";
import { Result } from "@marivo/utils";
import { AuthenticatedUseCase, UserContextService } from "../../shared/use-case.ts";
import { ShortcutBindingSchema } from "./shortcut-binding.schema.ts";
import type { UserPreferencesRepository } from "./user-preferences.repository.ts";
import { UserNotFound } from "./user-preferences.repository.ts";

export const SetUserShortcutsUseCaseInputSchema = z.object({
  // partial on purpose: absent actions keep their current/default binding
  shortcuts: z.partialRecord(z.enum(SHORTCUT_ACTIONS), ShortcutBindingSchema),
});

export const SetUserShortcutsUseCaseOutputSchema = z.object({
  shortcuts: z.record(z.enum(SHORTCUT_ACTIONS), ShortcutBindingSchema),
});

type SetUserShortcutsUseCaseInput = z.infer<typeof SetUserShortcutsUseCaseInputSchema>;
type SetUserShortcutsUseCaseOutput = z.infer<typeof SetUserShortcutsUseCaseOutputSchema>;

export class SetUserShortcutsUseCase extends AuthenticatedUseCase<{
  params: SetUserShortcutsUseCaseInput;
  success: SetUserShortcutsUseCaseOutput;
  failure: UserNotFound;
}> {
  constructor(repository: UserPreferencesRepository, userContextService: UserContextService) {
    super(userContextService);
    this.repository = repository;
  }

  async execute(input: SetUserShortcutsUseCaseInput) {
    const current = await this.repository.getShortcuts();
    if (current.isFailure()) {
      return Result.failure(current.errorOrThrow());
    }
    const merged: ShortcutsMap = parseShortcuts({ ...current.dataOrThrow(), ...input.shortcuts });
    const result = await this.repository.setShortcuts(merged);
    if (result.isFailure()) {
      return Result.failure(result.errorOrThrow());
    }
    return Result.ok({ shortcuts: result.dataOrThrow() });
  }

  private repository: UserPreferencesRepository;
}
