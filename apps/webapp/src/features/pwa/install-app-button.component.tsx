import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import { promptInstall, useInstallButtonVisible } from "./pwa.lib";

/**
 * issue 325: header button that triggers the browser's PWA install prompt.
 * Renders only while an install is possible (prompt captured, not yet installed).
 * `compact` (mobile header) renders the icon-only variant.
 */
function InstallAppButton(props: { compact?: boolean }) {
  const { t } = useTranslation("layout");
  const visible = useInstallButtonVisible();
  if (!visible) return null;
  return (
    <Button
      icon="install"
      onClick={() => void promptInstall()}
      title={t("installApp")}
      ariaLabel={t("installApp")}
    >
      {props.compact ? undefined : t("installApp")}
    </Button>
  );
}

export default InstallAppButton;
