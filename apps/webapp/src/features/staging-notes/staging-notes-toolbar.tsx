import { useTranslation } from "react-i18next";
import Toolbar from "../../components/toolbar.component";
import { useNotesToolbar } from "./staging-notes-toolbar.context";

/** Play-page toolbar shown on the staging-notes tab: undo/redo for the current page editor. */
export function StagingNotesToolbar() {
  const { t } = useTranslation("stagingNotes");
  const { handlers } = useNotesToolbar();
  return (
    <Toolbar
      definition={{
        items: [
          {
            id: "notes-undo",
            label: t("toolbar.undo"),
            icon: "undo",
            disabled: !handlers?.canUndo,
            onAction: () => handlers?.undo(),
          },
          {
            id: "notes-redo",
            label: t("toolbar.redo"),
            icon: "redo",
            disabled: !handlers?.canRedo,
            onAction: () => handlers?.redo(),
          },
        ],
      }}
    />
  );
}
