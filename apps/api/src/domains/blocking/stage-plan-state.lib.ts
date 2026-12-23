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

/** wall semantic types still supported (#330) */
const KNOWN_SEMANTIC_TYPES = new Set(["wall", "curtain", "stairs", "seat", "generic"]);
/** default opening widths when migrating a legacy door/window wall (#330) */
const LEGACY_OPENING_WIDTH_MM = { door: 900, window: 1200 } as const;

/**
 * Read-time migration (#330): a wall typed with a removed semantic is served
 * as a plain wall instead of failing the whole plan — one stale wall must
 * never wipe a play's plan. Legacy door/window walls additionally become an
 * opening object (deterministic id, centered on the wall, default width
 * clamped to the wall length) so the door survives as the openings feature.
 * The next save persists the migrated state.
 */
function migrateLegacyWallSemantics(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const state = value as {
    plan?: { floorplan?: { walls?: unknown } };
    openings?: unknown;
  };
  const walls = state.plan?.floorplan?.walls;
  if (!Array.isArray(walls)) return value;

  const migrated: Record<string, unknown>[] = [];
  let changed = false;
  const nextWalls = walls.map((w) => {
    if (typeof w !== "object" || w === null) return w;
    const wall = w as {
      id?: unknown;
      a?: { x?: unknown; y?: unknown };
      b?: { x?: unknown; y?: unknown };
      data?: { semantics?: { type?: unknown } };
    };
    const type = wall.data?.semantics?.type;
    if (typeof type !== "string" || KNOWN_SEMANTIC_TYPES.has(type)) return w;
    changed = true;
    const isOpening = type === "door" || type === "window";
    if (isOpening && typeof wall.id === "string") {
      const { a, b } = wall;
      if (
        typeof a?.x === "number" &&
        typeof a.y === "number" &&
        typeof b?.x === "number" &&
        typeof b.y === "number"
      ) {
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        migrated.push({
          id: `opening-legacy-${wall.id}`,
          kind: type,
          wallId: wall.id,
          offsetMm: Math.round(len / 2),
          widthMm: Math.max(1, Math.min(LEGACY_OPENING_WIDTH_MM[type], Math.round(len))),
        });
      }
    }
    return {
      ...wall,
      data: {
        ...(typeof wall.data === "object" && wall.data !== null ? wall.data : {}),
        semantics: { type: isOpening ? "wall" : "generic" },
      },
    };
  });
  if (!changed) return value;

  const existing = Array.isArray(state.openings) ? state.openings : [];
  const existingIds = new Set(
    existing.map((o) =>
      typeof o === "object" && o !== null ? (o as { id?: unknown }).id : undefined,
    ),
  );
  const openings = [...existing, ...migrated.filter((o) => !existingIds.has(o.id))];
  const result: Record<string, unknown> = {
    ...state,
    plan: {
      ...(typeof state.plan === "object" && state.plan !== null ? state.plan : {}),
      floorplan: {
        ...(typeof state.plan?.floorplan === "object" && state.plan.floorplan !== null
          ? state.plan.floorplan
          : {}),
        walls: nextWalls,
      },
    },
  };
  if (openings.length > 0 || Array.isArray(state.openings)) result.openings = openings;
  return result;
}

/**
 * Read-time migration (#356): plans persisted before the rooms → areas
 * rename carry `plan.floorplan.rooms`; serve them as `areas`. The next save
 * persists the renamed key. Area objects keep their shape ({ id, wallIds,
 * data }) — only the array key changes.
 */
function migrateRoomsToAreas(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const state = value as { plan?: { floorplan?: Record<string, unknown> } };
  const floorplan = state.plan?.floorplan;
  if (typeof floorplan !== "object" || floorplan === null) return value;
  if (!("rooms" in floorplan) || "areas" in floorplan) return value;
  const { rooms, ...rest } = floorplan;
  return {
    ...state,
    plan: {
      ...(typeof state.plan === "object" && state.plan !== null ? state.plan : {}),
      floorplan: { ...rest, areas: rooms },
    },
  };
}

/**
 * Read-time migration (#356): the separator wall role was renamed from
 * "roomSeparator" to "separator" with the rooms → areas rework. The next
 * save persists the renamed role value.
 */
function migrateSeparatorRole(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const state = value as { plan?: { floorplan?: { walls?: unknown } } };
  const walls = state.plan?.floorplan?.walls;
  if (!Array.isArray(walls)) return value;
  let changed = false;
  const nextWalls = walls.map((w) => {
    if (typeof w !== "object" || w === null) return w;
    const wall = w as { data?: { style?: { role?: unknown } } };
    const style = wall.data?.style;
    if (typeof style !== "object" || style === null || style.role !== "roomSeparator") return w;
    changed = true;
    return {
      ...wall,
      data: {
        ...(typeof wall.data === "object" && wall.data !== null ? wall.data : {}),
        style: { ...style, role: "separator" },
      },
    };
  });
  if (!changed) return value;
  const floorplan = state.plan?.floorplan;
  return {
    ...state,
    plan: {
      ...(typeof state.plan === "object" && state.plan !== null ? state.plan : {}),
      floorplan: {
        ...(typeof floorplan === "object" && floorplan !== null ? floorplan : {}),
        walls: nextWalls,
      },
    },
  };
}

/**
 * Parse a stored stage-plan state (#330). Rows holding a legacy (pre-v2)
 * schemaVersion are served a fresh empty v2 plan — that data is scrapped by
 * design so plays keep working and plans can be rebuilt — while genuinely
 * corrupt v2 rows raise an InternalServerError. Walls carrying a removed
 * semantic type are migrated on read (see migrateLegacyWallSemantics),
 * pre-#356 plans carrying `floorplan.rooms` are served as `areas`
 * (see migrateRoomsToAreas), and the separator wall role renamed from
 * "roomSeparator" to "separator" (see migrateSeparatorRole).
 */
export function parseStoredStagePlanState(raw: unknown, name: string): StagePlanState {
  const value = parseJsonb(raw);
  const parsed = StagePlanStateSchema.safeParse(
    migrateSeparatorRole(migrateRoomsToAreas(migrateLegacyWallSemantics(value))),
  );
  if (parsed.success) return parsed.data;
  const version = (value as { schemaVersion?: unknown } | null)?.schemaVersion;
  if (version !== 2) {
    return emptyStagePlanState(name);
  }
  throw new InternalServerError(`Stored stage plan state is invalid: ${parsed.error.message}`);
}
