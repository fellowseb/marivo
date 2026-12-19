import { useState, type UIEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import BigCard from "../../components/big-card.component";
import { useTRPC } from "../../trpc";
import { MOBILE_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { PLAY_ROUTE_BASE, PLAY_URI_PARAM } from "../play-admin/play-page.component";
import logoFullUrl from "../../assets/marivo-app-logo-full-transparent.webp";
import styles from "./home-page.module.css";

const RECENT_PLAYS_COUNT = 3;
/** issue 325: phones show more recents in a scrollable list (see module.css) */
const RECENT_PLAYS_COUNT_MOBILE = 10;

function HomePage() {
  const { t, i18n } = useTranslation("home");
  const trpc = useTRPC();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  // issue 325: hide the "more below" affordance once the list is scrolled to
  // its end (CSS alone cannot detect the scroll position everywhere)
  const [recentsAtBottom, setRecentsAtBottom] = useState(false);
  const handleRecentsScroll = (event: UIEvent<HTMLUListElement>) => {
    const el = event.currentTarget;
    setRecentsAtBottom(el.scrollTop + el.clientHeight >= el.scrollHeight - 4);
  };
  const query = useQuery(trpc.plays.list.queryOptions());
  const recentPlays = (query.data?.plays ?? [])
    .slice()
    .sort(
      (a, b) =>
        (b.lastModifiedDate ?? b.createdDate).getTime() -
        (a.lastModifiedDate ?? a.createdDate).getTime(),
    )
    .slice(0, isMobile ? RECENT_PLAYS_COUNT_MOBILE : RECENT_PLAYS_COUNT);
  return (
    <div className={styles.container}>
      <img src={logoFullUrl} width={400} className={styles.logo} alt="Marivo" />
      <div className={styles.columns}>
        <div className={styles.column}>
          <BigCard to="/plays/new" icon="newPlay" title={t("newPlayCard")} />
        </div>
        <div className={styles.column}>
          <BigCard to="/plays" icon="browseFiles" title={t("myPlaysCard")} />
          <div className={styles.recentPlays}>
            <h2 className={styles.recentPlaysTitle}>{t("recentPlays")}</h2>
            {query.data ? (
              recentPlays.length ? (
                <div
                  className={
                    isMobile && recentPlays.length > 5 && !recentsAtBottom
                      ? `${styles.recentPlaysScroll} ${styles.scrollFade}`
                      : styles.recentPlaysScroll
                  }
                >
                  <ul className={styles.recentPlaysList} onScroll={handleRecentsScroll}>
                    {recentPlays.map((play) => (
                      <li key={play.uri}>
                        <NavLink
                          to={PLAY_ROUTE_BASE.replace(`:${PLAY_URI_PARAM}`, play.uri)}
                          className={styles.recentPlayLink}
                        >
                          <span className={styles.recentPlayTitle}>{play.title}</span>
                          <span className={styles.recentPlayDate}>
                            {t("lastModifiedOn", {
                              date: (play.lastModifiedDate ?? play.createdDate).toLocaleString(
                                i18n.language,
                              ),
                            })}
                          </span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className={styles.noRecentPlays}>{t("noRecentPlays")}</p>
              )
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default HomePage;
