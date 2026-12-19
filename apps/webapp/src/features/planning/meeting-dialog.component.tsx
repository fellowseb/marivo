import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Dialog } from "../../components/dialog.component";
import Button from "../../components/button.component";
import { useTRPC } from "../../trpc";
import {
  fromLocalInputValue,
  toLocalInputValue,
  type PlanningMeeting,
  type PlanningParticipant,
} from "./planning-events.lib";
import styles from "./planning-tab.module.css";

const MEETING_TYPES = [
  "rehearsal",
  "read-through",
  "tech",
  "dress",
  "performance",
  "meeting",
  "other",
] as const;

interface MeetingDialogProps {
  uri: string;
  participants: PlanningParticipant[];
  /** edit mode: the meeting being edited */
  meeting?: PlanningMeeting;
  /** create mode: pre-filled start (calendar slot) */
  slotStart?: Date;
  onClose: () => void;
}

/**
 * Create/edit meeting dialog (#322). Participants are a checkbox list with
 * invited/optional toggle; recurrence is a raw RRULE string (optional).
 */
export function MeetingDialog(props: MeetingDialogProps) {
  const { t } = useTranslation("planning");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const editing = props.meeting;

  // ESC closes the dialog wherever the focus is
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [props.onClose]);

  const [title, setTitle] = useState(editing?.title ?? "");
  const [type, setType] = useState<(typeof MEETING_TYPES)[number]>(editing?.type ?? "meeting");
  const now = new Date();
  const defaultStart = editing ? new Date(editing.startTs) : (props.slotStart ?? now);
  const defaultEnd = editing
    ? new Date(editing.endTs)
    : new Date((props.slotStart ?? now).getTime() + 60 * 60 * 1000);
  const [start, setStart] = useState(toLocalInputValue(defaultStart));
  const [end, setEnd] = useState(toLocalInputValue(defaultEnd));
  const [location, setLocation] = useState(editing?.location ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [rrule, setRrule] = useState(editing?.rrule ?? "");
  const [selected, setSelected] = useState<Record<number, PlanningParticipant["status"]>>(() => {
    const init: Record<number, PlanningParticipant["status"]> = {};
    for (const p of editing?.participants ?? []) init[p.userId] = p.status;
    return init;
  });
  const [error, setError] = useState<string | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: trpc.planning.listMeetings.queryKey({ uri: props.uri }),
    });
  };
  const createMutation = useMutation(
    trpc.planning.createMeeting.mutationOptions({
      onSuccess: () => {
        invalidate();
        props.onClose();
      },
      onError: (e) => setError(e.message),
    }),
  );
  const updateMutation = useMutation(
    trpc.planning.updateMeeting.mutationOptions({
      onSuccess: () => {
        invalidate();
        props.onClose();
      },
      onError: (e) => setError(e.message),
    }),
  );
  const deleteMutation = useMutation(
    trpc.planning.deleteMeeting.mutationOptions({
      onSuccess: () => {
        invalidate();
        props.onClose();
      },
      onError: (e) => setError(e.message),
    }),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const startTs = fromLocalInputValue(start);
    const endTs = fromLocalInputValue(end);
    if (endTs <= startTs) {
      setError(t("form.endAfterStart"));
      return;
    }
    const participants = Object.entries(selected).map(([userId, status]) => ({
      userId: Number(userId),
      status,
    }));
    if (editing) {
      updateMutation.mutate({
        uri: props.uri,
        id: editing.id,
        title,
        type,
        startTs,
        endTs,
        location,
        description,
        rrule: rrule.trim() === "" ? null : rrule.trim(),
        participants,
      });
    } else {
      createMutation.mutate({
        uri: props.uri,
        title,
        type,
        startTs,
        endTs,
        location,
        description,
        rrule: rrule.trim() === "" ? null : rrule.trim(),
        participants,
      });
    }
  };

  const toggleParticipant = (userId: number) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (next[userId]) delete next[userId];
      else next[userId] = "invited";
      return next;
    });
  };
  // invited -> optional -> accepted -> declined -> invited
  const STATUS_CYCLE: PlanningParticipant["status"][] = [
    "invited",
    "optional",
    "accepted",
    "declined",
  ];
  const cycleStatus = (userId: number) => {
    setSelected((prev) => {
      const idx = STATUS_CYCLE.indexOf(prev[userId] ?? "invited");
      return { ...prev, [userId]: STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length] };
    });
  };

  return (
    <Dialog
      title={editing ? t("form.editTitle") : t("form.createTitle")}
      icon="planning"
      onBackdropClick={props.onClose}
      customClassNames={[styles.meetingDialog]}
      actions={
        <>
          {editing ? (
            confirmDelete ? (
              <Button
                variant="normal"
                icon="error"
                onClick={() => deleteMutation.mutate({ uri: props.uri, id: editing.id })}
              >
                {t("form.deleteConfirm")}
              </Button>
            ) : (
              <Button variant="discrete" icon="delete" onClick={() => setConfirmDelete(true)}>
                {t("form.delete")}
              </Button>
            )
          ) : null}
          <Button variant="discrete" icon="close" onClick={props.onClose}>
            {t("form.cancel")}
          </Button>
          <Button
            variant="normal"
            icon="save"
            onClick={(e) => {
              e.preventDefault();
              void submit(e as unknown as FormEvent);
            }}
            disabled={title.trim() === "" || createMutation.isPending || updateMutation.isPending}
          >
            {t("form.save")}
          </Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          <span>{t("form.title")}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
            data-testid="meeting-title"
          />
        </label>
        <label className={styles.field}>
          <span>{t("form.type")}</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as (typeof MEETING_TYPES)[number])}
          >
            {MEETING_TYPES.map((mt) => (
              <option key={mt} value={mt}>
                {t(`types.${mt}`)}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.fieldRow}>
          <label className={styles.field}>
            <span>{t("form.start")}</span>
            <input
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              required
              data-testid="meeting-start"
            />
          </label>
          <label className={styles.field}>
            <span>{t("form.end")}</span>
            <input
              type="datetime-local"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              required
              data-testid="meeting-end"
            />
          </label>
        </div>
        <label className={styles.field}>
          <span>{t("form.location")}</span>
          <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} />
        </label>
        <label className={styles.field}>
          <span>{t("form.description")}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={5000}
          />
        </label>
        <label className={styles.field}>
          <span>{t("form.rrule")}</span>
          <input
            value={rrule}
            onChange={(e) => setRrule(e.target.value)}
            placeholder="FREQ=WEEKLY;COUNT=4"
            maxLength={1000}
            data-testid="meeting-rrule"
          />
          <small className={styles.hint}>{t("form.rruleHint")}</small>
        </label>
        <fieldset className={styles.field}>
          <legend>{t("form.participants")}</legend>
          <ul className={styles.participantList}>
            {props.participants.map((p) => (
              <li key={p.userId}>
                <label>
                  <input
                    type="checkbox"
                    checked={p.userId in selected}
                    onChange={() => toggleParticipant(p.userId)}
                  />
                  {p.fullName || p.username}
                  <span className={styles.role}> ({p.role})</span>
                </label>
                {p.userId in selected ? (
                  <button
                    type="button"
                    className={styles.statusToggle}
                    onClick={() => cycleStatus(p.userId)}
                  >
                    {t(`form.${selected[p.userId]}`)}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </fieldset>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
