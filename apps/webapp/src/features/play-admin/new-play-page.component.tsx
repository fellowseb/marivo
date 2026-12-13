import { NavLink } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import { HeaderBreadcrumbs } from "../../layouts/header.component";
import FlowStep from "../../components/flow-step.component";
import BigCard from "../../components/big-card.component";
import { OngoingImportsSection } from "./ongoing-imports-section.component";
import styles from "./new-play-page.module.css";
import { useCollectionMetadataContext } from "./collection-metadata.context";
import Flex from "../../components/flex.component";

export function NewPlayPageBreadcrumbs() {
  const { t } = useTranslation("layout");
  return (
    <HeaderBreadcrumbs
      key="new-play"
      crumbs={[
        <NavLink
          to={{
            pathname: "/plays/new",
          }}
        >
          {t("newPlay")}
        </NavLink>,
      ]}
    />
  );
}

export function NewPlayPage() {
  const { t } = useTranslation("newPlay");
  const { count } = useCollectionMetadataContext();
  return (
    <FlowStep title={t("title")}>
      <Flex direction="column" grow={1} justify="stretch" align="stretch" gap={10}>
        {t("intro")}
        <div className={styles.cardsRow}>
          <BigCard to="import" icon="import" title={t("import.title")}>
            {t("import.subtitle")}
          </BigCard>
          <BigCard
            to="from-collection"
            icon="browseFiles"
            title={
              <Trans
                i18nKey="newPlay:collection.title"
                count={count}
                components={{ strong: <strong /> }}
              />
            }
          >
            {t("collection.subtitle.line1")}
            <br />
            {t("collection.subtitle.line2")}
            <br />
            {t("collection.subtitle.line3")}
          </BigCard>
          <BigCard to="empty" icon="new" title={t("empty.title")}>
            {t("empty.subtitle")}
          </BigCard>
        </div>
        <OngoingImportsSection />
      </Flex>
    </FlowStep>
  );
}

export default NewPlayPage;
