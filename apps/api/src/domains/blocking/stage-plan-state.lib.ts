import { InternalServerError } from "../../shared/error.ts";
import {
  StagePlanStateSchema,
  emptyStagePlanState,
  type StagePlanState,
} from "./blocking.models.ts";

function parseJsonb(raw: unknown): unknown {
  // postgres.js may return jsonb either parsed or as a raw string
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

/**
 * Parse a stored stage-plan state (#330). Rows holding a legacy (pre-v2)
 * schemaVersion are served a fresh empty v2 plan — that data is scrapped by
 * design so plays keep working and plans can be rebuilt — while genuinely
 * corrupt v2 rows raise an InternalServerError.
 */
export function parseStoredStagePlanState(raw: unknown, name: string): StagePlanState {
  const value = parseJsonb(raw);
  const parsed = StagePlanStateSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const version = (value as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version !== 2) {
    return emptyStagePlanState(name);
  }
  throw new InternalServerError(`Stored stage plan state is invalid: ${parsed.error.message}`);
}
