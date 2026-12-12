import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Combobox from "../../components/combobox.component";
import { Dialog } from "../../components/dialog.component";
import { useTRPC } from "../../trpc";
import type { StagePlanState } from "./stage-plan.models";
import styles from "./blocking-stage-library-dialog.module.css";

type LibraryPlanSummary = {
  id: number;
  name: string;
  isGeneric: boolean;
  layoutType?: "proscenium" | "thrust" | "arena" | "blackbox" | "traverse" | null;
  theatreName?: string | null;
  city?: string | null;
  country?: string | null;
  widthMm: number;
  heightMm: number;
  seatCount: number;
};

type KindFilter = "all" | "generic" | "venues";
type SeatFilter = "any" | "0" | "50" | "200" | "500";
type SizeFilter = "any" | "small" | "medium" | "large";

export interface StageLibraryDialogProps {
  /** collectionStagePlanId of the current project plan (highlighted/disabled) */
  currentPlanId: number | null;
  canWrite: boolean;
  onClose: () => void;
  /** apply the chosen library plan (full plan incl. state, already fetched for the preview) */
  onApply: (plan: { id: number; state: StagePlanState }) => void;
}

const SEAT_FILTERS: { id: SeatFilter; min: number }[] = [
  { id: "any", min: 0 },
  { id: "0", min: 1 },
  { id: "50", min: 50 },
  { id: "200", min: 200 },
  { id: "500", min: 500 },
];

const SIZE_FILTERS: { id: SizeFilter; test: (wMm: number) => boolean }[] = [
  { id: "any", test: () => true },
  { id: "small", test: (w) => w < 8000 },
  { id: "medium", test: (w) => w >= 8000 && w <= 15000 },
  { id: "large", test: (w) => w > 15000 },
];

/** Mini 2D preview of a floorplan's background (rect geometries), in an SVG box. */
function FloorplanPreview(props: { state: StagePlanState }) {
  const { t } = useTranslation("blocking");
  const { width, height } = props.state.plan.dimensionsMm;
  const elements = props.state.plan.background.elements;
  const boxW = 160;
  const boxH = 110;
  const scale = Math.min(boxW / width, boxH / height);
  return (
    <svg
      className={styles.preview}
      viewBox={`0 0 ${boxW} ${boxH}`}
      role="img"
      aria-label={t("floorplanLibrary.previewLabel")}
    >
      <rect
        x={0}
        y={0}
        width={width * scale}
        height={height * scale}
        className={styles.previewStage}
      />
      {elements
        .filter((el) => el.geometry.kind === "rect")
        .map((el) => {
          const g = el.geometry as {
            kind: "rect";
            xMm: number;
            yMm: number;
            widthMm: number;
            heightMm: number;
          };
          return (
            <rect
              key={el.id}
              x={g.xMm * scale}
              y={g.yMm * scale}
              width={Math.max(1, g.widthMm * scale)}
              height={Math.max(1, g.heightMm * scale)}
              className={
                el.semantics.type === "wall"
                  ? styles.previewWall
                  : el.semantics.type === "seat"
                    ? styles.previewSeat
                    : styles.previewGeneric
              }
            />
          );
        })}
      {elements
        .filter((el) => el.geometry.kind === "path")
        .map((el) => {
          const g = el.geometry as { kind: "path"; points: { xMm: number; yMm: number }[] };
          return (
            <polyline
              key={el.id}
              points={g.points.map((p) => `${p.xMm * scale},${p.yMm * scale}`).join(" ")}
              className={
                el.semantics.type === "wall" ? styles.previewWallLine : styles.previewGenericLine
              }
            />
          );
        })}
    </svg>
  );
}

/**
 * Stage floorplan library dialog (#307): browse the server-side collection of
 * floorplans (generic layouts + real venues), filter by text / kind / size /
 * seats / country, preview the selected plan, and apply it to the project.
 */
export function StageLibraryDialog(props: StageLibraryDialogProps) {
  const { t } = useTranslation("blocking");
  const trpc = useTRPC();

  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [country, setCountry] = useState<string>("any");
  const [seats, setSeats] = useState<SeatFilter>("any");
  const [size, setSize] = useState<SizeFilter>("any");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // ESC cancels the dialog wherever the focus is
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [props.onClose]);

  const listQuery = useQuery(
    trpc.blockingCollection.listStageLibraryPlans.queryOptions({
      query: query.trim() || undefined,
      genericOnly: kind === "generic" ? true : undefined,
    }),
  );
  const plans = (listQuery.data?.plans ?? []) as LibraryPlanSummary[];

  const countries = useMemo(
    () => [...new Set(plans.map((p) => p.country).filter((c): c is string => Boolean(c)))].sort(),
    [plans],
  );

  const filtered = useMemo(() => {
    const seatMin = SEAT_FILTERS.find((s) => s.id === seats)?.min ?? 0;
    const sizeTest = SIZE_FILTERS.find((s) => s.id === size)?.test ?? (() => true);
    return plans.filter(
      (p) =>
        (kind === "all" || (kind === "generic") === p.isGeneric) &&
        (country === "any" || p.country === country) &&
        p.seatCount >= seatMin &&
        sizeTest(p.widthMm),
    );
  }, [plans, kind, country, seats, size]);

  const selected = filtered.find((p) => p.id === selectedId) ?? null;
  const previewQuery = useQuery({
    ...trpc.blockingCollection.getStageLibraryPlan.queryOptions({ id: selected?.id ?? 0 }),
    enabled: selected != null,
  });

  const metaLine = (p: LibraryPlanSummary) =>
    p.isGeneric
      ? t(`floorplanLibrary.layoutTypes.${p.layoutType ?? "generic"}`, {
          defaultValue: p.layoutType ?? "",
        })
      : [p.theatreName, p.city, p.country].filter(Boolean).join(" — ");

  return (
    <Dialog
      title={t("floorplanLibrary.title")}
      icon="staging"
      onBackdropClick={props.onClose}
      customClassNames={[styles.dialog]}
      actions={
        <>
          <Button onClick={props.onClose}>{t("floorplanLibrary.cancel")}</Button>
          <Button
            disabled={
              !props.canWrite ||
              selected == null ||
              selected.id === props.currentPlanId ||
              !previewQuery.data
            }
            title={props.canWrite ? undefined : t("floorplanLibrary.readOnlyHint")}
            onClick={() => {
              if (selected && previewQuery.data)
                props.onApply({ id: selected.id, state: previewQuery.data.state });
            }}
          >
            {t("floorplanLibrary.use")}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <div className={styles.filters}>
          <input
            type="search"
            className={styles.query}
            placeholder={t("floorplanLibrary.filter")}
            aria-label={t("floorplanLibrary.filter")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Combobox
            ariaLabel={t("floorplanLibrary.kind")}
            options={[
              { id: "all", label: t("floorplanLibrary.kinds.all") },
              { id: "generic", label: t("floorplanLibrary.kinds.generic") },
              { id: "venues", label: t("floorplanLibrary.kinds.venues") },
            ]}
            value={kind}
            onChange={(v) => setKind(v)}
          />
          <Combobox
            ariaLabel={t("floorplanLibrary.country")}
            options={[
              { id: "any", label: t("floorplanLibrary.any") },
              ...countries.map((c) => ({ id: c, label: c })),
            ]}
            value={country}
            onChange={(v) => setCountry(v)}
          />
          <Combobox
            ariaLabel={t("floorplanLibrary.seats")}
            options={SEAT_FILTERS.map((s) => ({
              id: s.id,
              label:
                s.id === "any"
                  ? t("floorplanLibrary.any")
                  : t("floorplanLibrary.seatMin", { n: s.min }),
            }))}
            value={seats}
            onChange={(v) => setSeats(v)}
          />
          <Combobox
            ariaLabel={t("floorplanLibrary.size")}
            options={SIZE_FILTERS.map((s) => ({
              id: s.id,
              label: t(`floorplanLibrary.sizes.${s.id}`),
            }))}
            value={size}
            onChange={(v) => setSize(v)}
          />
        </div>
        <div className={styles.columns}>
          <ul className={styles.list} aria-label={t("floorplanLibrary.title")}>
            {listQuery.isLoading ? (
              <li className={styles.empty}>{t("common:loading")}</li>
            ) : filtered.length === 0 ? (
              <li className={styles.empty}>{t("floorplanLibrary.empty")}</li>
            ) : (
              filtered.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={p.id === selectedId ? styles.rowActive : styles.row}
                    aria-pressed={p.id === selectedId}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <span className={styles.rowName}>{p.name}</span>
                    <span className={styles.rowMeta}>{metaLine(p)}</span>
                    <span className={styles.rowMeta}>
                      {t("floorplanLibrary.dims", { w: p.widthMm / 1000, h: p.heightMm / 1000 })} ·{" "}
                      {t("floorplanLibrary.seatCount", { count: p.seatCount })}
                      {p.id === props.currentPlanId ? ` · ${t("floorplanLibrary.current")}` : ""}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <div className={styles.previewPane}>
            {selected ? (
              <>
                <div className={styles.previewName}>{selected.name}</div>
                {previewQuery.data ? (
                  <FloorplanPreview state={previewQuery.data.state} />
                ) : (
                  <div className={styles.empty}>{t("common:loading")}</div>
                )}
              </>
            ) : (
              <div className={styles.empty}>{t("floorplanLibrary.selectHint")}</div>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export default StageLibraryDialog;
