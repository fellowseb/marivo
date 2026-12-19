import { useTranslation } from "react-i18next";
import { useState } from "react";
import Button from "../../components/button.component";
import { Form, FormInput, FormRow, FormSection } from "../../components/form.component";
import { usePlayContext } from "../play-admin/play.context";
import DeletePlayDialog from "./delete-play-dialog.component";
import styles from "./general-settings.module.css";

function GeneralSettings() {
  const { t } = useTranslation("settings");
  const [showDeleteConfirmDialog, setShowDeleteConfirmDialog] = useState(false);
  const playDetails = usePlayContext();
  const ready = playDetails?.isOk();
  const playTitle = ready ? playDetails.dataOrThrow().details.title : "";
  const playUri = ready ? playDetails.dataOrThrow().details.uri : "";

  const handleDelete = () => {
    setShowDeleteConfirmDialog(true);
  };

  const handleCloseDialog = () => {
    setShowDeleteConfirmDialog(false);
  };

  return ready ? (
    <>
      <Form>
        <FormRow label={t("general.playTitle")} htmlFor="play-title">
          <FormInput
            id="play-title"
            type="text"
            value={playDetails.dataOrThrow().details.title}
            size={40}
            readOnly
          />
        </FormRow>
        <FormRow label={t("general.creationDate")}>
          <span>{playDetails.dataOrThrow().details.createdDate.toLocaleString()}</span>
        </FormRow>
        <FormRow label={t("general.lastModificationDate")}>
          <span>{playDetails.dataOrThrow().details.lastModifiedDate.toLocaleString()}</span>
        </FormRow>
        <FormRow label={t("general.archive")}>
          <Button icon="archive">Archive</Button>
        </FormRow>
        <FormSection title="Danger zone" variant="danger">
          <FormRow label={t("general.delete")}>
            <Button icon="delete" onClick={handleDelete}>
              Delete
            </Button>
          </FormRow>
        </FormSection>
      </Form>
      {showDeleteConfirmDialog && playUri && (
        <div className={styles.modalContainer}>
          <DeletePlayDialog playTitle={playTitle} playUri={playUri} onClose={handleCloseDialog} />
        </div>
      )}
    </>
  ) : null;
}

export default GeneralSettings;
