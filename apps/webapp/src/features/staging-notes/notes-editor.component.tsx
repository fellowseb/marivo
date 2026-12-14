import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import EditorJS from "@editorjs/editorjs";
import Header from "@editorjs/header";
import List from "@editorjs/list";
import ImageTool from "@editorjs/image";
import Table from "@editorjs/table";
import DragDrop from "editorjs-drag-drop";
import { useNotesToolbar } from "./staging-notes-toolbar.context";
import { uploadNotesImage } from "./upload-notes-image";
import { dashListItemText } from "./notes-shortcuts";
import type { EditorJsDocument } from "./staging-notes.models.ts";
import styles from "./staging-notes.module.css";

interface NotesEditorProps {
  uri: string;
  initialContent: EditorJsDocument;
  readOnly: boolean;
  /** debounced by the caller; receives the saved document */
  onSave: (doc: EditorJsDocument) => void;
  /** admin-only: sync the title (first header block) / description (second block) to the page metadata */
  onMetaChange?: (title: string, description: string) => void;
}

type Block = { id?: string; type: string; data: Record<string, unknown> };

/** doc equality ignoring generated block ids (Editor.js fires onChange once on init) */
const docSignature = (doc: EditorJsDocument) =>
  JSON.stringify({
    ...doc,
    blocks: (doc.blocks as Block[]).map(({ id: _id, ...rest }) => rest),
  });

/**
 * Editor.js wrapper for a staging-notes page. Autosave on change (debounced
 * by the caller) and snapshot-based undo/redo, exposed to the play-page
 * toolbar through NotesToolbarProvider.
 *
 * The first block is the page title (level-1 header) and the second the
 * description — they are part of the editable content.
 */
export function NotesEditor(props: NotesEditorProps) {
  const holderRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorJS | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const { setHandlers } = useNotesToolbar();
  const auth = useAuth();
  const uriRef = useRef(props.uri);
  uriRef.current = props.uri;
  const apiUrl = import.meta.env.VITE_MARIVO_TRPC_API_URL as string;
  // snapshot stacks + current doc, kept in refs so callbacks stay stable
  const pastRef = useRef<EditorJsDocument[]>([]);
  const futureRef = useRef<EditorJsDocument[]>([]);
  const currentRef = useRef<EditorJsDocument>(props.initialContent);
  // effect token: a stale editor (StrictMode double-mount) must never destroy
  // the DOM of the editor that replaced it
  const tokenRef = useRef(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // editor.render() fires onChange; suppress stack bookkeeping while restoring a snapshot
  const suppressOnChangeRef = useRef(false);

  // Editor.js 2.31 exports its API (save/render/destroy) only once isReady
  // resolves
  const readyEditor = () => editorRef.current?.isReady.then(() => editorRef.current ?? null);

  useEffect(() => {
    const parent = holderRef.current;
    if (!parent) return;
    const token = ++tokenRef.current;
    // dedicated container per editor instance: a stale instance (StrictMode
    // double-mount) can only ever render into its own node, which the cleanup
    // removes from the DOM synchronously
    const container = document.createElement("div");
    parent.appendChild(container);
    let cancelled = false;
    /** "- " at the start of a paragraph becomes an unordered list item */
    const convertDashList = async () => {
      await editor.isReady.catch(() => {});
      if (cancelled || tokenRef.current !== token) return;
      const index = editor.blocks.getCurrentBlockIndex();
      const block = editor.blocks.getBlockByIndex(index);
      if (!block || block.name !== "paragraph") return;
      const item = dashListItemText(block.holder.textContent ?? "");
      if (item === null) return;
      editor.blocks.insert(
        "list",
        { style: "unordered", items: [item] },
        undefined,
        index,
        true,
        true,
      );
      editor.caret.setToBlock(index, item.length > 0 ? "end" : "default");
    };
    const onInput = () => {
      void convertDashList();
    };
    const editor = new EditorJS({
      holder: container,
      data: props.initialContent as never,
      readOnly: props.readOnly,
      onReady: () => {
        // drag blocks by the toolbar's settings handle (⋮⋮); only the live
        // instance may attach (StrictMode double-mount guard)
        if (!props.readOnly && tokenRef.current === token) new DragDrop(editor);
      },
      tools: {
        header: { class: Header, config: { levels: [1, 2, 3], defaultLevel: 2 } },
        list: List,
        table: Table,
        image: {
          class: ImageTool,
          config: {
            uploader: {
              // paste / drag & drop of image files: presigned PUT to Garage
              uploadByFile: (file: File) => uploadNotesImage(auth, apiUrl, uriRef.current, file),
              uploadByUrl: async (url: string) => ({ success: 1 as const, file: { url } }),
            },
          },
        },
      },
      onChange: () => {
        void editor.isReady.then(async () => {
          if (cancelled || suppressOnChangeRef.current || !editorRef.current) return;
          const doc = (await editorRef.current.save()) as unknown as EditorJsDocument;
          if (docSignature(doc) === docSignature(currentRef.current)) return; // phantom change (init)
          pastRef.current.push(currentRef.current);
          if (pastRef.current.length > 100) pastRef.current.shift();
          futureRef.current = [];
          currentRef.current = doc;
          setCanUndo(pastRef.current.length > 0);
          setCanRedo(false);
          // debounced autosave
          if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
          saveTimerRef.current = setTimeout(() => props.onSave(doc), 800);
          // debounced metadata sync (title = first header block, description = second block)
          if (props.onMetaChange) {
            const blocks = doc.blocks as Block[];
            const title = blocks[0]?.type === "header" ? String(blocks[0].data.text ?? "") : "";
            const description =
              blocks[1]?.type === "paragraph" ? String(blocks[1].data.text ?? "") : "";
            if (metaTimerRef.current) clearTimeout(metaTimerRef.current);
            metaTimerRef.current = setTimeout(() => props.onMetaChange?.(title, description), 800);
          }
        });
      },
    });
    editorRef.current = editor;
    if (!props.readOnly) container.addEventListener("input", onInput);
    return () => {
      cancelled = true;
      container.removeEventListener("input", onInput);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (metaTimerRef.current) clearTimeout(metaTimerRef.current);
      container.remove();
      const stale = editor;
      void stale.isReady
        .then(() => {
          // only the latest editor instance may be destroyed
          if (tokenRef.current === token) stale.destroy();
        })
        .catch(() => {});
      if (tokenRef.current === token) editorRef.current = null;
      setHandlers(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.readOnly]);

  // publish undo/redo handlers to the play-page toolbar
  useEffect(() => {
    if (props.readOnly) return;
    setHandlers({
      undo: () => void handleUndo(),
      redo: () => void handleRedo(),
      canUndo,
      canRedo,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUndo, canRedo, props.readOnly]);

  const renderDoc = async (doc: EditorJsDocument) => {
    const editor = await readyEditor();
    if (!editor) return;
    currentRef.current = doc;
    suppressOnChangeRef.current = true;
    try {
      await editor.render(doc as never);
    } finally {
      suppressOnChangeRef.current = false;
    }
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
  };

  const handleUndo = async () => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(currentRef.current);
    await renderDoc(prev);
  };

  const handleRedo = async () => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(currentRef.current);
    await renderDoc(next);
  };

  return <div ref={holderRef} className={styles.editorHolder} />;
}
