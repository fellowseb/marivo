import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import {
  getInstallState,
  isRunningStandalone,
  promptInstall,
  subscribeInstallState,
} from "./pwa.lib";

/**
 * issue 325: header button that triggers the browser's PWA install prompt.
 * Renders only while an install is possible (prompt captured, not yet installed).
 */
function InstallAppButton() {
  const { t } = useTranslation("layout");
  const state = useSyncExternalStore(subscribeInstallState, getInstallState);
  if (state.installed || isRunningStandalone() || !state.canInstall) return null;
  return (
    <Button icon="install" onClick={() => void promptInstall()} title={t("installApp")}>
      {t("installApp")}
    </Button>
  );
}

export default InstallAppButton;
