import { logger } from "./logger";

/**
 * localStorage key prefix of the per-play cached script state
 * (single source of truth shared with script-persistence.ts).
 */
export const SCRIPT_STATE_STORAGE_PREFIX = "marivo:script-state:";

function isQuotaError(e: unknown): boolean {
  return (
    e instanceof DOMException &&
    (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED")
  );
}

/**
 * Remove the oldest persisted script-state entries (by their savedAt
 * timestamp), keeping the `keep` most recent ones. Script states are a local
 * cache of server data, so evicting old ones is safe.
 */
function evictOldestScriptStates(keep: number): void {
  const entries: { key: string; savedAt: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(SCRIPT_STATE_STORAGE_PREFIX)) continue;
    let savedAt = 0;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) ?? "{}") as { savedAt?: string };
      savedAt = parsed.savedAt ? Date.parse(parsed.savedAt) : 0;
    } catch {
      // unparsable entry: treat as oldest so it gets evicted first
    }
    entries.push({ key, savedAt });
  }
  entries.sort((a, b) => a.savedAt - b.savedAt);
  for (let i = 0; i < entries.length - keep; i++) {
    try {
      localStorage.removeItem(entries[i].key);
    } catch {
      // ignore individual removal failures
    }
  }
}

/**
 * localStorage.setItem that survives a full quota: when the write fails with
 * QuotaExceededError, the oldest per-play script-state cache entries are
 * evicted (they are regenerable from the server) and the write is retried.
 * Returns false when the write ultimately fails; never throws.
 */
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    if (!isQuotaError(error)) {
      logger.warn("failed to save to localStorage", { key, error });
      return false;
    }
    for (const keep of [5, 0]) {
      try {
        evictOldestScriptStates(keep);
        localStorage.setItem(key, value);
        return true;
      } catch (retryError) {
        if (!isQuotaError(retryError)) {
          logger.warn("failed to save to localStorage", { key, error: retryError });
          return false;
        }
      }
    }
    logger.warn("failed to save to localStorage (quota exceeded)", { key });
    return false;
  }
}
