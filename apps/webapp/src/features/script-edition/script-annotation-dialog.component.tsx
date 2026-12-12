import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import styles from "./script-annotation-dialog.module.css";

export interface ScriptAnnotationDialogProps {
  /** when set, the annotation targets this word range of the line (#310) */
  selection?: { startChar: number; endChar: number } | null;
  onClose: () => void;
  onSave: (text: string) => void;
}

/** Modal to write an inline script annotation (#310). */
export function ScriptAnnotationDialog(props: ScriptAnnotationDialogProps) {
  const { t } = useTranslation("script");
  const [text, setText] = useState("");
  return (
    <Dialog
      title={t("annotations.dialogTitle")}
      icon="characterLine"
      onBackdropClick={props.onClose}
      customClassNames={[styles.dialog]}
      actions={
        <>
          <Button onClick={props.onClose}>{t("annotations.cancel")}</Button>
          <Button
            disabled={text.trim().length === 0}
            onClick={() => {
              props.onSave(text.trim());
              props.onClose();
            }}
          >
            {t("annotations.save")}
          </Button>
        </>
      }
    >
      <textarea
        className={styles.textarea}
        aria-label={t("annotations.dialogTitle")}
        placeholder={t("annotations.placeholder")}
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") props.onClose();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) {
            props.onSave(text.trim());
            props.onClose();
          }
        }}
      />
      {props.selection ? <p className={styles.hint}>{t("annotations.selectionHint")}</p> : null}
    </Dialog>
  );
}

export default ScriptAnnotationDialog;
