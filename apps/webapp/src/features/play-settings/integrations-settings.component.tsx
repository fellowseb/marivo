import { useTranslation } from "react-i18next";
import { Form, FormInput, FormRow, FormSection } from "../../components/form.component";

function IntegrationsSettings() {
  const { t } = useTranslation("settings");
  return (
    <Form>
      <FormSection title="Notifications">
        <FormRow label={t("integrations.notifyWhatsapp")}>
          <input type="checkbox" />
          <FormInput type="text" size={36} defaultValue="WhatsApp Group ID" disabled={true} />
        </FormRow>
        <FormRow label={t("integrations.scriptUpdates")}>
          <input type="checkbox" />
        </FormRow>
        <FormRow label="Director's notebook updates">
          <input type="checkbox" />
        </FormRow>
        <FormRow label={t("integrations.blockingUpdates")}>
          <input type="checkbox" />
        </FormRow>
        <FormRow label={t("integrations.planningUpdates")}>
          <input type="checkbox" />
        </FormRow>
        <FormRow label={t("integrations.planningReminders")}>
          <input type="checkbox" />
        </FormRow>
      </FormSection>
    </Form>
  );
}

export default IntegrationsSettings;
