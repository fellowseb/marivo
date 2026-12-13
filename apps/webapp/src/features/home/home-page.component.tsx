import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router";
import Icon from "../../components/icon.component";
import { useTRPC } from "../../trpc";
import { PLAY_ROUTE_BASE, PLAY_URI_PARAM } from "../play-admin/play-page.component";
import logoFullUrl from "../../assets/marivo-app-logo-full-transparent.webp";
import styles from "./home-page.module.css";

const RECENT_PLAYS_COUNT = 3;

function HomePage() {
  const { t, i18n } = useTranslation("home");
  const trpc = useTRPC();
  const query = useQuery(trpc.plays.list.queryOptions());
  const recentPlays = (query.data?.plays ?? [])
    .slice()
    .sort(
      (a, b) =>
        (b.lastModifiedDate ?? b.createdDate).getTime() -
        (a.lastModifiedDate ?? a.createdDate).getTime(),
    )
    .slice(0, RECENT_PLAYS_COUNT);
  return (
    <div className={styles.container}>
      <img src={logoFullUrl} width={400} className={styles.logo} alt="Marivo" />
      <div className={styles.columns}>
        <div className={styles.column}>
          <NavLink to="/plays/new" className={styles.card}>
            <Icon value="newPlay" size="large" mode="secondary" />
            <span className={styles.cardTitle}>{t("newPlayCard")}</span>
          </NavLink>
        </div>
        <div className={styles.column}>
          <NavLink to="/plays" className={styles.card}>
            <Icon value="browseFiles" size="large" mode="secondary" />
            <span className={styles.cardTitle}>{t("myPlaysCard")}</span>
          </NavLink>
          <div className={styles.recentPlays}>
            <h2 className={styles.recentPlaysTitle}>{t("recentPlays")}</h2>
            {query.data ? (
              recentPlays.length ? (
                <ul className={styles.recentPlaysList}>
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
