import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../../trpc";
import type { ScriptCharacter } from "./stage-state.lib";
import {
  DEFAULT_PLAN_NAME,
  DEFAULT_STAGE_GRID_MM,
  commitHistory,
  createEmptyStagePlanState,
  ensureCharactersOnStage,
  ensureStateConfigurations,
  initHistory,
  redoHistory,
  undoHistory,
  type StageHistory,
} from "./stage-state.lib";
import type { StagePlanState } from "./stage-plan.models";

/** Debounce before persisting local stage edits (ms). */
export const STAGE_AUTOSAVE_DEBOUNCE_MS = 1500;

export interface StagePlanController {
  /** local working copy of the plan state (null while loading) */
  state: StagePlanState | null;
  planName: string;
  version: number;
  loading: boolean;
  canWrite: boolean;
  saving: boolean;
  saveError: string | null;
  /** when the plan was last persisted to the server (status bar, #290) */
  lastSavedAt: Date | null;
  /** local working copy differs from the last persisted state (#290) */
  unsaved: boolean;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  snapEnabled: boolean;
  toggleSnap: () => void;
  gridMm: number;
  /** show the snap-grid overlay on the 2D view (#312) */
  showGrid: boolean;
  toggleShowGrid: () => void;
  /** simplified B&W render mode (#330 phase 3) */
  simplifiedView: boolean;
  toggleSimplifiedView: () => void;
  /** apply a new state: pushed onto the undo stack + autosaved */
  commit: (next: StagePlanState) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Loads the play's active stage plan (#208 API) and keeps a local working
 * copy with undo/redo and debounced LWW autosave (#210).
 */
export function useStagePlan(
  uri: string,
  characters: ScriptCharacter[],
  canWrite: boolean,
): StagePlanController {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const planQuery = useQuery(trpc.blocking.getStagePlan.queryOptions({ uri }));

  const [history, setHistory] = useState<StageHistory | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [simplifiedView, setSimplifiedView] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  // last state known to be persisted (server or initial load)
  const savedRef = useRef<StagePlanState | null>(null);
  const versionRef = useRef(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveMutation = useMutation(
    trpc.blocking.saveStagePlan.mutationOptions({
      onSuccess: (res, vars) => {
        savedRef.current = vars.state;
        versionRef.current = res.version;
        setSaveError(null);
        setLastSavedAt(new Date());
      },
      onError: (e) => {
        setSaveError(e.message);
        // LWW conflict or any failure: refetch the server state so the
        // next external change is not silently overwritten
        queryClient.invalidateQueries({
          queryKey: trpc.blocking.getStagePlan.queryKey({ uri }),
        });
        // On a version conflict the local versionRef is stale forever (every
        // retry would conflict again): allow re-initialising from the
        // refetched server plan — server wins, like a manual reload
        if (e.message.includes("modified by someone else")) {
          initializedRef.current = false;
        }
      },
    }),
  );

  // initialise local state once: from the server plan, or from an empty
  // plan when the play has none yet (first save inserts with version 1)
  const serverPlan = planQuery.data?.plan;
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    if (serverPlan) {
      initializedRef.current = true;
      versionRef.current = serverPlan.version;
      // the loaded plan IS the last persisted state: seed the status bar (#290)
      setLastSavedAt(serverPlan.lastModifiedDate);
      // migrate pre-#238 elements: each gets a default configuration
      const migrated = ensureStateConfigurations(serverPlan.state);
      savedRef.current = migrated;
      setHistory(initHistory(ensureCharactersOnStage(migrated, characters)));
    } else if (planQuery.isError) {
      initializedRef.current = true;
      versionRef.current = 1;
      const initial = ensureCharactersOnStage(
        createEmptyStagePlanState(DEFAULT_PLAN_NAME),
        characters,
      );
      savedRef.current = initial;
      setHistory(initHistory(initial));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverPlan, planQuery.isError]);

  // script characters that appear later are placed on stage automatically
  useEffect(() => {
    if (characters.length === 0) return;
    setHistory((h) => {
      if (!h) return h;
      const next = ensureCharactersOnStage(h.present, characters);
      return next === h.present ? h : commitHistory(h, next);
    });
  }, [characters]);

  // debounced autosave of the working copy
  useEffect(() => {
    if (!history || !canWrite) return;
    if (history.present === savedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const stateToSave = history.present;
    saveTimerRef.current = setTimeout(() => {
      saveMutation.mutate({
        uri,
        name: stateToSave.plan.name,
        state: stateToSave,
        version: versionRef.current,
        description: serverPlan?.description ?? null,
        stageLabel: serverPlan?.stageLabel ?? null,
      });
    }, STAGE_AUTOSAVE_DEBOUNCE_MS);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, canWrite, uri]);

  const commit = useCallback((next: StagePlanState) => {
    setHistory((h) => (h ? commitHistory(h, next) : initHistory(next)));
  }, []);

  const undo = useCallback(() => setHistory((h) => (h ? undoHistory(h) : h)), []);
  const redo = useCallback(() => setHistory((h) => (h ? redoHistory(h) : h)), []);
  const toggleSnap = useCallback(() => setSnapEnabled((v) => !v), []);
  const toggleShowGrid = useCallback(() => setShowGrid((v) => !v), []);
  const toggleSimplifiedView = useCallback(() => setSimplifiedView((v) => !v), []);

  return useMemo(
    () => ({
      state: history?.present ?? null,
      planName: history?.present.plan.name ?? serverPlan?.name ?? "",
      version: versionRef.current,
      loading: !history && planQuery.isLoading,
      canWrite,
      saving: saveMutation.isPending,
      saveError,
      lastSavedAt,
      unsaved: Boolean(history && history.present !== savedRef.current),
      selectedId,
      setSelectedId,
      snapEnabled,
      toggleSnap,
      gridMm: DEFAULT_STAGE_GRID_MM,
      showGrid,
      toggleShowGrid,
      simplifiedView,
      toggleSimplifiedView,
      commit,
      undo,
      redo,
      canUndo: (history?.past.length ?? 0) > 0,
      canRedo: (history?.future.length ?? 0) > 0,
    }),
    [
      history,
      serverPlan?.name,
      planQuery.isLoading,
      canWrite,
      saveMutation.isPending,
      saveError,
      selectedId,
      snapEnabled,
      toggleSnap,
      showGrid,
      toggleShowGrid,
      simplifiedView,
      toggleSimplifiedView,
      commit,
      undo,
      redo,
    ],
  );
}

export { createEmptyStagePlanState };
