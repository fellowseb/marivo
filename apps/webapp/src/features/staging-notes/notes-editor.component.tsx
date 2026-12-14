import { useEffect, useRef, useState } from "react";
import EditorJS from "@editorjs/editorjs";
import Header from "@editorjs/header";
import List from "@editorjs/list";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import type { EditorJsDocument } from "./staging-notes.models.ts";
import styles from "./staging-notes.module.css";

interface NotesEditorProps {
  initialContent: EditorJsDocument;
  readOnly: boolean;
  /** debounced by the caller; receives the saved document */
  onSave: (doc: EditorJsDocument) => void;
}

/**
 * Editor.js wrapper for a staging-notes page with a small toolbar holding
 * undo/redo (snapshot-based, local to the page) and autosave on change.
 */
export function NotesEditor(props: NotesEditorProps) {
  const { t } = useTranslation("stagingNotes");
  const holderRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorJS | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  // snapshot stacks + current doc, kept in refs so onChange stays stable
  const pastRef = useRef<EditorJsDocument[]>([]);
  const futureRef = useRef<EditorJsDocument[]>([]);
  const currentRef = useRef<EditorJsDocument>(props.initialContent);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!holderRef.current) return;
    let cancelled = false;
    const editor = new EditorJS({
      holder: holderRef.current,
      data: props.initialContent as never,
      readOnly: props.readOnly,
      tools: {
        header: { class: Header, config: { levels: [2, 3], defaultLevel: 2 } },
        list: List,
      },
      onChange: () => {
        // Editor.js 2.31 exports its API (save/render/destroy) only once
        // isReady resolves
        void editor.isReady.then(async () => {
          if (cancelled || !editorRef.current) return;
          const doc = (await editorRef.current.save()) as unknown as EditorJsDocument;
          // push the previous snapshot for undo
          pastRef.current.push(currentRef.current);
          if (pastRef.current.length > 100) pastRef.current.shift();
          futureRef.current = [];
          currentRef.current = doc;
          setCanUndo(pastRef.current.length > 0);
          setCanRedo(false);
          // debounced autosave
          if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
          saveTimerRef.current = setTimeout(() => props.onSave(doc), 800);
        });
      },
    });
    editorRef.current = editor;
    return () => {
      cancelled = true;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      // destroy is only available after isReady
      void editor.isReady.then(() => editor.destroy()).catch(() => {});
      editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.readOnly]);

  const renderDoc = async (doc: EditorJsDocument) => {
    const editor = editorRef.current;
    if (!editor) return;
    currentRef.current = doc;
    await editor.isReady;
    await editor.render(doc as never);
    setCanUndo(pastRef.current.length > 0);
    setCanRedo(futureRef.current.length > 0);
  };

  const handleUndo = async () => {
    const prev = pastRef.current.pop();
    if (!prev || !editorRef.current) return;
    futureRef.current.push(currentRef.current);
    await renderDoc(prev);
  };

  const handleRedo = async () => {
    const next = futureRef.current.pop();
    if (!next || !editorRef.current) return;
    pastRef.current.push(currentRef.current);
    await renderDoc(next);
  };

  return (
    <div className={styles.editorWrap}>
      {!props.readOnly ? (
        <div className={styles.editorToolbar}>
          <Button icon="undo" onClick={() => void handleUndo()} disabled={!canUndo}>
            {t("editor.undo")}
          </Button>
          <Button icon="redo" onClick={() => void handleRedo()} disabled={!canRedo}>
            {t("editor.redo")}
          </Button>
        </div>
      ) : null}
      <div ref={holderRef} className={styles.editorHolder} />
    </div>
  );
}
