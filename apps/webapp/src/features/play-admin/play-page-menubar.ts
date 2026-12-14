import type { MenuBarDefinition } from "../../components/menubar.component";
import type { TFunction } from "i18next";

export function makePlayMenuDefinition(t: TFunction<"layout">, playUri: string): MenuBarDefinition {
  // absolute paths: relative "../x" breaks on deeper sub-routes like
  // /plays/edit/:uri/staging-notes/:slug
  const base = `/plays/edit/${playUri}`;
  return {
    items: [
      {
        label: t("playMenu.script"),
        path: `${base}/script`,
        icon: "script",
        accessPermission: "scriptRead",
      },
      {
        label: t("playMenu.stagingNotes"),
        path: `${base}/staging-notes`,
        icon: "staging",
        accessPermission: "stagingNotesRead",
      },
      {
        label: t("playMenu.blocking"),
        path: `${base}/blocking`,
        icon: "blocking",
        accessPermission: "blockingRead",
      },
      {
        label: t("playMenu.memorization"),
        path: `${base}/memorize`,
        icon: "memorize",
        accessPermission: "memorizeRead",
      },
      {
        label: t("playMenu.planning"),
        path: `${base}/planning`,
        icon: "planning",
        accessPermission: "planningRead",
      },
      {
        label: t("playMenu.settings"),
        path: `${base}/settings`,
        icon: "settings",
        accessPermission: "settingsRead",
      },
    ],
  };
}
