import { useState, type ReactNode } from "react";
import { NavLink } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import { HeaderBreadcrumbs } from "../../layouts/header.component";
import FlowStep from "../../components/flow-step.component";
import BigCard from "../../components/big-card.component";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import type { IconValue } from "../../components/icon.component";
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

type NewPlayCardId = "import" | "collection" | "empty";

interface NewPlayCard {
  id: NewPlayCardId;
  to: string;
  icon: IconValue;
  title: string;
  tooltip: ReactNode;
}

export function NewPlayPage() {
  const { t } = useTranslation("newPlay");
  const { count } = useCollectionMetadataContext();
  // issue 325: on phones the hover tooltips are unreachable — a "?" button on
  // each card opens its description in a dialog instead
  const [helpCardId, setHelpCardId] = useState<NewPlayCardId | null>(null);

  const cards: NewPlayCard[] = [
    {
      id: "import",
      to: "import",
      icon: "downloadCloud",
      title: t("import.cardTitle"),
      tooltip: t("import.subtitle"),
    },
    {
      id: "collection",
      to: "from-collection",
      icon: "browseFiles",
      title: t("collection.cardTitle"),
      tooltip: (
        <>
          <Trans
            i18nKey="newPlay:collection.title"
            count={count}
            components={{ strong: <strong /> }}
          />
          <br />
          {t("collection.subtitle.line1")}
          <br />
          {t("collection.subtitle.line2")}
          <br />
          {t("collection.subtitle.line3")}
        </>
      ),
    },
    {
      id: "empty",
      to: "empty",
      icon: "new",
      title: t("empty.cardTitle"),
      tooltip: t("empty.subtitle"),
    },
  ];
  const helpCard = cards.find((card) => card.id === helpCardId) ?? null;

  return (
    <FlowStep title={t("title")}>
      <Flex direction="column" grow={1} justify="stretch" align="stretch" gap={10}>
        {t("intro")}
        <div className={styles.cardsRow}>
          {cards.map((card) => (
            <div key={card.id} className={styles.cardColumn}>
              <BigCard
                to={card.to}
                icon={card.icon}
                title={card.title}
                className={styles.newPlayCard}
              />
              <Button
                icon="help"
                variant="discrete"
                size="small"
                ariaLabel={t("cardHelp")}
                customClassNames={[styles.cardHelpButton]}
                iconCustomClassNames={[styles.cardHelpIcon]}
                onClick={() => setHelpCardId(card.id)}
              />
              <div className={styles.cardTooltip}>{card.tooltip}</div>
            </div>
          ))}
        </div>
        <OngoingImportsSection />
      </Flex>
      {helpCard ? (
        <Dialog
          title={helpCard.title}
          icon={helpCard.icon}
          onBackdropClick={() => setHelpCardId(null)}
          onKeyUp={(event) => {
            if (event.key === "Escape") setHelpCardId(null);
          }}
          actions={<Button onClick={() => setHelpCardId(null)}>{t("common:close")}</Button>}
        >
          <p className={styles.helpText}>{helpCard.tooltip}</p>
        </Dialog>
      ) : null}
    </FlowStep>
  );
}

export default NewPlayPage;
