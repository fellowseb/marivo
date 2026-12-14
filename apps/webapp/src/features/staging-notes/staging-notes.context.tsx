import { createContext, useContext, useMemo, type PropsWithChildren } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "../../trpc";
import type { NotesMenuEntry } from "./staging-notes.models.ts";
import { buildNotesTree, type NotesTreeNode } from "./staging-notes.models.ts";

interface StagingNotesContextValue {
  uri: string;
  pages: NotesMenuEntry[];
  tree: NotesTreeNode[];
  canAdmin: boolean;
  loading: boolean;
  isError: boolean;
  createPage: (input: {
    title: string;
    icon?: string;
    description?: string;
    parentId?: string | null;
  }) => Promise<string | null>; // resolves to the new page slug
  updatePage: (
    pageId: string,
    patch: { title?: string; icon?: string; description?: string; archived?: boolean },
  ) => Promise<void>;
  deletePage: (pageId: string) => Promise<number>; // deleted descendants count
}

const StagingNotesContext = createContext<StagingNotesContextValue | null>(null);

export function StagingNotesProvider(props: PropsWithChildren<{ uri: string }>) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.stagingNotes.listPages.queryOptions({ uri: props.uri }));
  const pages = useMemo(() => query.data?.pages ?? [], [query.data]);
  const tree = useMemo(() => buildNotesTree(pages), [pages]);
  const canAdmin = query.data?.canAdmin ?? false;

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: trpc.stagingNotes.listPages.queryKey({ uri: props.uri }),
    });

  const createMutation = useMutation(
    trpc.stagingNotes.createPage.mutationOptions({
      onSuccess: async () => {
        await invalidate();
      },
    }),
  );
  const updateMutation = useMutation(
    trpc.stagingNotes.updatePage.mutationOptions({ onSuccess: () => invalidate() }),
  );
  const deleteMutation = useMutation(
    trpc.stagingNotes.deletePage.mutationOptions({ onSuccess: () => invalidate() }),
  );

  const value: StagingNotesContextValue = {
    uri: props.uri,
    pages,
    tree,
    canAdmin,
    loading: query.isLoading,
    isError: query.isError,
    createPage: async (input) => {
      const res = await createMutation.mutateAsync({ uri: props.uri, ...input });
      return res.page.slug;
    },
    updatePage: async (pageId, patch) => {
      await updateMutation.mutateAsync({ uri: props.uri, pageId, ...patch });
    },
    deletePage: async (pageId) => {
      const res = await deleteMutation.mutateAsync({ uri: props.uri, pageId });
      return res.deletedDescendants;
    },
  };
  return (
    <StagingNotesContext.Provider value={value}>{props.children}</StagingNotesContext.Provider>
  );
}

export function useStagingNotes(): StagingNotesContextValue {
  const ctx = useContext(StagingNotesContext);
  if (!ctx) throw new Error("useStagingNotes must be used within StagingNotesProvider");
  return ctx;
}
