import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { Calendar, dateFnsLocalizer, type View } from "react-big-calendar";
import "react-big-calendar/lib/css/react-big-calendar.css";
import { format, parse, startOfWeek, getDay, addMonths, startOfMonth, endOfMonth } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import { createEvents } from "ics";
import { PLAY_URI_PARAM } from "../play-admin/play-page.component";
import { useTRPC } from "../../trpc";
import Button from "../../components/button.component";
import Icon from "../../components/icon.component";
import Tabs from "../../components/tabs.component";
import DotsLoader from "../../components/dots-loader.component";
import { MeetingDialog } from "./meeting-dialog.component";
import {
  countParticipantResponses,
  downloadTextFile,
  findConflictingOccurrenceKeys,
  meetingsToCalendarEvents,
  meetingsToIcsEvents,
  splitEventsByNow,
  type CalendarEvent,
  type PlanningMeeting,
} from "./planning-events.lib";
import styles from "./planning-tab.module.css";

/** how many occurrences each side-panel list shows before the "+N more" button */
const LIST_LIMIT = 6;

type DialogState =
  | { mode: "create"; slotStart?: Date }
  | { mode: "edit"; meeting: PlanningMeeting }
  | null;

/**
 * The "Planning" tab (#322): meetings/rehearsals of the play on a
 * month/week/day/agenda calendar (react-big-calendar + date-fns localizer),
 * with conflict badges and ICS export. Availabilities were dropped from v1.
 */
export default function PlanningTab() {
  const { t, i18n } = useTranslation("planning");
  const params = useParams();
  const uri = params[PLAY_URI_PARAM] ?? "";
  const trpc = useTRPC();

  const meetingsQuery = useQuery(trpc.planning.listMeetings.queryOptions({ uri }));
  const participantsQuery = useQuery(trpc.planning.listParticipants.queryOptions({ uri }));

  const [view, setView] = useState<View>("month");
  const [date, setDate] = useState(new Date());
  const [dialog, setDialog] = useState<DialogState>(null);
  // how many rows each side-panel list currently shows ("+N more" grows it)
  const [listLimits, setListLimits] = useState({ upcoming: LIST_LIMIT, past: LIST_LIMIT });

  const localizer = useMemo(
    () =>
      dateFnsLocalizer({
        format,
        parse,
        startOfWeek: (d, options) => startOfWeek(d, options),
        getDay,
        locales: { en: enUS, fr },
        defaultLocale: i18n.language?.startsWith("fr") ? "fr" : "en",
      }),
    [i18n.language],
  );

  const meetings = useMemo(() => meetingsQuery.data?.meetings ?? [], [meetingsQuery.data]);
  const canWrite = meetingsQuery.data?.canWrite ?? false;

  // expand over a generous window so month, week and agenda views all work
  const range = useMemo(() => {
    const start = startOfMonth(addMonths(date, -1));
    const end = endOfMonth(addMonths(date, 2));
    return { start, end };
  }, [date]);

  const events = useMemo(
    () => meetingsToCalendarEvents(meetings, range.start, range.end),
    [meetings, range],
  );
  const conflictedKeys = useMemo(
    () => findConflictingOccurrenceKeys(meetings, range.start, range.end),
    [meetings, range],
  );

  // side panel lists ("upcoming"/"past") expand over a wide window around now,
  // independent of the calendar's current navigation date
  const now = useMemo(() => new Date(), []);
  const listRange = useMemo(() => ({ start: addMonths(now, -12), end: addMonths(now, 24) }), [now]);
  const { upcoming, past } = useMemo(
    () => splitEventsByNow(meetingsToCalendarEvents(meetings, listRange.start, listRange.end), now),
    [meetings, listRange, now],
  );
  const listConflictedKeys = useMemo(
    () => findConflictingOccurrenceKeys(meetings, listRange.start, listRange.end),
    [meetings, listRange],
  );
  const locale = i18n.language?.startsWith("fr") ? fr : enUS;

  const formatEventDate = (d: Date) => format(d, "EEE d MMM yyyy, HH:mm", { locale });

  const renderEventList = (list: CalendarEvent[], section: "upcoming" | "past") => {
    const limit = listLimits[section];
    const hiddenCount = list.length - limit;
    return (
      <div className={styles.sideListWrap}>
        {list.length === 0 ? (
          <p className={styles.empty}>{t(section === "upcoming" ? "noUpcoming" : "noPast")}</p>
        ) : (
          <ul className={styles.sideList} data-testid={`${section}-list`}>
            {list.slice(0, limit).map((event) => {
              const responses = countParticipantResponses(event.meeting.participants);
              return (
                <li key={event.key}>
                  <button
                    type="button"
                    className={
                      styles.sideItem +
                      (listConflictedKeys.has(event.key) ? ` ${styles.conflictItem}` : "")
                    }
                    onClick={() => setDialog({ mode: "edit", meeting: event.meeting })}
                    title={listConflictedKeys.has(event.key) ? t("conflictTooltip") : event.title}
                  >
                    <span className={styles.sideDate}>{formatEventDate(event.start)}</span>
                    <span className={styles.sideTitle}>{event.title}</span>
                    <span className={styles.sideType}>{t(`types.${event.meeting.type}`)}</span>
                    {event.meeting.participants.length > 0 ? (
                      <span
                        className={styles.sideResponses}
                        data-testid="side-responses"
                        title={t("responsesTooltip", { ...responses })}
                      >
                        <span className={styles.respAccepted}>
                          <Icon
                            value="accept"
                            size="small"
                            mode="secondary"
                            customClassNames={[styles.respIconAccepted]}
                          />{" "}
                          {responses.accepted}
                        </span>
                        <span className={styles.respDeclined}>
                          <Icon
                            value="decline"
                            size="small"
                            mode="secondary"
                            customClassNames={[styles.respIconDeclined]}
                          />{" "}
                          {responses.declined}
                        </span>
                        <span className={styles.respPending}>? {responses.pending}</span>
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {hiddenCount > 0 ? (
          <button
            type="button"
            className={styles.moreButton}
            data-testid={`${section}-more`}
            onClick={() =>
              setListLimits((prev) => ({ ...prev, [section]: prev[section] + LIST_LIMIT }))
            }
          >
            {t("showMore", { count: hiddenCount })}
          </button>
        ) : null}
      </div>
    );
  };

  const exportIcs = () => {
    const { error, value } = createEvents(meetingsToIcsEvents(meetings));
    if (error || !value) return;
    downloadTextFile("planning.ics", value, "text/calendar");
  };

  if (meetingsQuery.isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loaderWrap}>
          <DotsLoader size="xlarge" />
        </div>
      </div>
    );
  }

  if (meetingsQuery.isError) {
    return (
      <div className={styles.container}>
        <p role="alert">{t("loadError")}</p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <h1 className={styles.title}>{t("title")}</h1>
        <div className={styles.toolbarActions}>
          <Button variant="normal" size="small" onClick={exportIcs}>
            <Icon value="downloadFile" size="small" /> {t("exportIcs")}
          </Button>
          {canWrite ? (
            <Button variant="normal" size="small" onClick={() => setDialog({ mode: "create" })}>
              <Icon value="new" size="small" /> {t("newMeeting")}
            </Button>
          ) : null}
        </div>
      </div>
      <div className={styles.content}>
        <div className={styles.calendarWrap}>
          <Calendar<CalendarEvent, PlanningMeeting>
            localizer={localizer}
            events={events}
            view={view}
            onView={setView}
            date={date}
            onNavigate={setDate}
            views={["month", "week", "day", "agenda"]}
            onSelectEvent={(event) => setDialog({ mode: "edit", meeting: event.meeting })}
            onSelectSlot={
              canWrite ? ({ start }) => setDialog({ mode: "create", slotStart: start }) : undefined
            }
            selectable={canWrite}
            eventPropGetter={(event) => ({
              className: conflictedKeys.has(event.key) ? styles.conflictEvent : undefined,
              title: conflictedKeys.has(event.key) ? t("conflictTooltip") : event.title,
            })}
            messages={{
              month: t("views.month"),
              week: t("views.week"),
              day: t("views.day"),
              agenda: t("views.agenda"),
              today: t("today"),
              previous: t("previous"),
              next: t("next"),
              showMore: (n) => t("showMore", { count: n }),
            }}
          />
        </div>
        <aside className={styles.sidePanel} aria-label={t("listTitle")}>
          <Tabs
            containerClass={styles.sideTabs}
            tabs={[
              { name: t("upcoming"), ContentComponent: renderEventList(upcoming, "upcoming") },
              { name: t("past"), ContentComponent: renderEventList(past, "past") },
            ]}
          />
        </aside>
      </div>
      {dialog ? (
        <MeetingDialog
          uri={uri}
          participants={participantsQuery.data?.participants ?? []}
          meeting={dialog.mode === "edit" ? dialog.meeting : undefined}
          slotStart={dialog.mode === "create" ? dialog.slotStart : undefined}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
