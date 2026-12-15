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
import DotsLoader from "../../components/dots-loader.component";
import { MeetingDialog } from "./meeting-dialog.component";
import {
  downloadTextFile,
  findConflictingOccurrenceKeys,
  meetingsToCalendarEvents,
  meetingsToIcsEvents,
  type CalendarEvent,
  type PlanningMeeting,
} from "./planning-events.lib";
import styles from "./planning-tab.module.css";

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
            <Button variant="standout" size="small" onClick={() => setDialog({ mode: "create" })}>
              <Icon value="new" size="small" /> {t("newMeeting")}
            </Button>
          ) : null}
        </div>
      </div>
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
