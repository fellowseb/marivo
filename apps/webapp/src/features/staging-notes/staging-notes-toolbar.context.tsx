import { createContext, useContext, useState, type PropsWithChildren } from "react";

export interface NotesToolbarHandlers {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface NotesToolbarContextValue {
  handlers: NotesToolbarHandlers | null;
  setHandlers: (h: NotesToolbarHandlers | null) => void;
}

const NotesToolbarContext = createContext<NotesToolbarContextValue>({
  handlers: null,
  setHandlers: () => {},
});

/** Lets the page toolbar trigger the current page editor's undo/redo. */
export function NotesToolbarProvider(props: PropsWithChildren) {
  const [handlers, setHandlers] = useState<NotesToolbarHandlers | null>(null);
  return (
    <NotesToolbarContext.Provider value={{ handlers, setHandlers }}>
      {props.children}
    </NotesToolbarContext.Provider>
  );
}

export function useNotesToolbar() {
  return useContext(NotesToolbarContext);
}
