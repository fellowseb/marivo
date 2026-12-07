import {
  parseShortcuts,
  Result,
  type LanguageValue,
  type ShortcutsMap,
  type ThemeValue,
} from "@marivo/utils";
import { UserRepositoryBase } from "../../shared/user-repository-base.ts";
import { AppError } from "../../shared/error.ts";

export class UserNotFound extends AppError {
  constructor() {
    super("User not found", "NOT_FOUND");
  }
}

export interface UserPreferencesRepository {
  getTheme(): Promise<Result<ThemeValue, UserNotFound>>;
  setTheme(theme: ThemeValue): Promise<Result<ThemeValue, UserNotFound>>;
  getLanguage(): Promise<Result<LanguageValue, UserNotFound>>;
  setLanguage(language: LanguageValue): Promise<Result<LanguageValue, UserNotFound>>;
  getShortcuts(): Promise<Result<ShortcutsMap, UserNotFound>>;
  setShortcuts(shortcuts: ShortcutsMap): Promise<Result<ShortcutsMap, UserNotFound>>;
}

export class PostgresUserPreferencesRepository
  extends UserRepositoryBase
  implements UserPreferencesRepository
{
  async getTheme(): Promise<Result<ThemeValue, UserNotFound>> {
    const [row] = await this.sql<
      { theme: ThemeValue }[]
    >`SELECT theme FROM users WHERE id = ${this.userId()}`;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(row.theme);
  }

  async setTheme(theme: ThemeValue): Promise<Result<ThemeValue, UserNotFound>> {
    const [row] = await this.sql<{ theme: ThemeValue }[]>`
      UPDATE users SET theme = ${theme} WHERE id = ${this.userId()} RETURNING theme
    `;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(row.theme);
  }

  async getLanguage(): Promise<Result<LanguageValue, UserNotFound>> {
    const [row] = await this.sql<
      { language: LanguageValue }[]
    >`SELECT language FROM users WHERE id = ${this.userId()}`;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(row.language);
  }

  async setLanguage(language: LanguageValue): Promise<Result<LanguageValue, UserNotFound>> {
    const [row] = await this.sql<{ language: LanguageValue }[]>`
      UPDATE users SET language = ${language} WHERE id = ${this.userId()} RETURNING language
    `;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(row.language);
  }

  async getShortcuts(): Promise<Result<ShortcutsMap, UserNotFound>> {
    const [row] = await this.sql<
      { shortcuts: unknown }[]
    >`SELECT shortcuts FROM users WHERE id = ${this.userId()}`;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(parseShortcuts(parseJsonb(row.shortcuts)));
  }

  async setShortcuts(shortcuts: ShortcutsMap): Promise<Result<ShortcutsMap, UserNotFound>> {
    const [row] = await this.sql<{ shortcuts: unknown }[]>`
      UPDATE users SET shortcuts = ${JSON.stringify(shortcuts)}::jsonb
      WHERE id = ${this.userId()} RETURNING shortcuts
    `;
    if (!row) {
      return Result.failure(new UserNotFound());
    }
    return Result.ok(parseShortcuts(parseJsonb(row.shortcuts)));
  }
}

/** postgres.js can hand jsonb back as a raw string; normalize to an object. */
function parseJsonb(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
}
