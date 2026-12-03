import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import HorizontalTabs from "../../components/tabs-horizontal.component";
import {
  DEFAULT_CHARACTER_VISUAL_ID,
  DEFAULT_PROP_VISUAL_ID,
  VISUAL_CATEGORIES,
  findVisual,
  visualDefaultColor,
  visualsByKind,
  type VisualLibraryItem,
  type VisualParameter,
} from "./blocking-visuals.lib";
import VisualPreview from "./blocking-visual-preview.component";
import styles from "./blocking-configuration-dialog.module.css";

/** Values edited in the configuration dialog (#238). */
export interface ConfigurationDialogValues {
  name: string;
  description?: string;
  visualId: string;
  color: string;
  widthMm: number;
  heightMm: number;
  /** extra data-driven catalog parameters (#247), beyond color/dimensions */
  params?: Record<string, string | number>;
}

/** Full dialog values: the element name + its (first) configuration. */
export interface ElementDialogValues {
  elementName: string;
  configuration: ConfigurationDialogValues;
}

interface ConfigurationDialogProps {
  mode: "create" | "edit" | "add";
  kind: "prop" | "character";
  initial?: ElementDialogValues;
  /** default element name in create mode, e.g. "PROP 3" */
  defaultElementName?: string;
  onSave: (values: ElementDialogValues) => void;
  onCancel: () => void;
}

const PREVIEW_SIZE_PX = 140;
const THUMB_SIZE_PX = 56;
const ALL_CATEGORIES = "all";

/**
 * Editable parameters of a visual: its declared params plus width/height mm
 * (always editable, even for visuals that don't declare them as params).
 */
function effectiveParams(visual: VisualLibraryItem): VisualParameter[] {
  const params = [...visual.params];
  if (!params.some((p) => p.key === "widthMm")) {
    params.push({
      key: "widthMm",
      labelKey: "visuals.paramWidth",
      type: "mm",
      default: visual.defaultWidthMm,
      min: 50,
    });
  }
  if (!params.some((p) => p.key === "heightMm")) {
    params.push({
      key: "heightMm",
      labelKey: "visuals.paramHeight",
      type: "mm",
      default: visual.defaultHeightMm,
      min: 50,
    });
  }
  return params;
}

/** Seed the editable parameter record of a visual, optionally from an existing configuration. */
function seedParams(
  visual: VisualLibraryItem,
  initial?: ConfigurationDialogValues,
): Record<string, string | number> {
  const seed: Record<string, string | number> = {};
  for (const p of effectiveParams(visual)) seed[p.key] = p.default;
  if (initial) {
    const colorKey = visual.params.find((p) => p.type === "color")?.key;
    if (colorKey && initial.color) seed[colorKey] = initial.color;
    seed.widthMm = initial.widthMm;
    seed.heightMm = initial.heightMm;
    if (initial.params) Object.assign(seed, initial.params);
  }
  return seed;
}

/**
 * Modal to create or edit an element configuration (#238): name, optional
 * description, a visual browsed in the filterable 2D catalog (#247: category
 * tabs + search + a fixed 4x5 thumbnail grid), a big preview on the right
 * with the item's data-driven parameters (colors, dimensions) below it.
 */
export function ConfigurationDialog(props: ConfigurationDialogProps) {
  const { t } = useTranslation("blocking");
  const visuals = visualsByKind(props.kind);
  const initialVisual =
    findVisual(props.initial?.configuration.visualId ?? "") ??
    visuals.find(
      (v) =>
        v.id ===
        (props.kind === "character" ? DEFAULT_CHARACTER_VISUAL_ID : DEFAULT_PROP_VISUAL_ID),
    ) ??
    visuals[0];
  const [elementName, setElementName] = useState(
    props.initial?.elementName ?? props.defaultElementName ?? "",
  );
  const [name, setName] = useState(
    props.initial?.configuration.name ?? t("configurationDialog.defaultConfigName"),
  );
  const [description, setDescription] = useState(props.initial?.configuration.description ?? "");
  const [visualId, setVisualId] = useState(
    props.initial?.configuration.visualId ?? initialVisual.id,
  );
  // parameters are kept per visual while browsing the catalog, so switching
  // to another item and coming back restores the configured values
  const [paramsByVisual, setParamsByVisual] = useState<
    Record<string, Record<string, string | number>>
  >(() => ({ [initialVisual.id]: seedParams(initialVisual, props.initial?.configuration) }));
  const [search, setSearch] = useState("");
  // when editing/adding, open the catalog on the tab of the current visual's
  // category; in create mode browse all visuals
  const [categoryId, setCategoryId] = useState<string>(() =>
    props.initial?.configuration
      ? (findVisual(props.initial.configuration.visualId)?.categoryId ?? ALL_CATEGORIES)
      : ALL_CATEGORIES,
  );

  // ESC behaves like Cancel
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") props.onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title =
    props.mode === "edit"
      ? t("configurationDialog.titleEdit")
      : props.mode === "add"
        ? t("configurationDialog.titleAdd")
        : props.kind === "prop"
          ? t("configurationDialog.titleCreateProp")
          : t("configurationDialog.titleCreateCharacter");

  // the element name is only editable when creating the element
  const nameEditable = props.mode === "create";

  const selectedVisual = findVisual(visualId) ?? initialVisual;
  const params = paramsByVisual[visualId] ?? seedParams(selectedVisual);
  const setParam = (key: string, value: string | number) =>
    setParamsByVisual((prev) => ({
      ...prev,
      [visualId]: { ...(prev[visualId] ?? seedParams(selectedVisual)), [key]: value },
    }));
  const colorParamKey = selectedVisual.params.find((p) => p.type === "color")?.key;
  const color = String(params[colorParamKey ?? "color"] ?? visualDefaultColor(selectedVisual));
  const widthMm = Number(params.widthMm ?? selectedVisual.defaultWidthMm);
  const heightMm = Number(params.heightMm ?? selectedVisual.defaultHeightMm);

  // category tabs: "All" plus the categories available for this element kind
  const tabCategories = useMemo(() => {
    const ids = new Set(visuals.map((v) => v.categoryId));
    return [
      { id: ALL_CATEGORIES, labelKey: "visualCategories.all" },
      ...VISUAL_CATEGORIES.filter((c) => ids.has(c.id)),
    ];
  }, [visuals]);

  // catalog items of one tab, filtered by the free-text search
  const filteredVisuals = (catId: string) => {
    const needle = search.trim().toLowerCase();
    return visuals.filter((v) => {
      if (catId !== ALL_CATEGORIES && v.categoryId !== catId) return false;
      if (!needle) return true;
      return (
        t(v.labelKey).toLowerCase().includes(needle) ||
        t(v.descriptionKey).toLowerCase().includes(needle)
      );
    });
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    // searching browses the whole catalog, not just the current tab
    if (value.trim()) setCategoryId(ALL_CATEGORIES);
  };

  const handleVisualSelect = (id: string) => {
    if (!findVisual(id)) return;
    // keep the parameters already configured for this visual (if any)
    setVisualId(id);
  };

  const handleSave = () => {
    const trimmedElement = elementName.trim();
    if (nameEditable && !trimmedElement) return;
    // persist only the parameters that do not map onto color/widthMm/heightMm
    const { widthMm: _w, heightMm: _h, [colorParamKey ?? "color"]: _c, ...extraParams } = params;
    props.onSave({
      elementName: trimmedElement,
      configuration: {
        name: name.trim() || t("configurationDialog.defaultConfigName"),
        description: description.trim() ? description.trim() : undefined,
        visualId,
        color,
        widthMm: Math.max(50, Math.round(widthMm)),
        heightMm: Math.max(50, Math.round(heightMm)),
        params: Object.keys(extraParams).length > 0 ? extraParams : undefined,
      },
    });
  };

  const catalogGrid = (catId: string) => (
    <div className={styles.catalogGrid} role="listbox" aria-label={t("configurationDialog.visual")}>
      {filteredVisuals(catId).map((v) => (
        <button
          key={v.id}
          type="button"
          role="option"
          aria-selected={v.id === visualId}
          title={t(v.descriptionKey)}
          className={v.id === visualId ? styles.catalogItemSelected : styles.catalogItem}
          onClick={() => handleVisualSelect(v.id)}
        >
          <VisualPreview
            kind={props.kind}
            visualId={v.id}
            color={String(
              (v.params.find((p) => p.type === "color")?.default as string) ??
                visualDefaultColor(v),
            )}
            widthMm={v.defaultWidthMm}
            heightMm={v.defaultHeightMm}
            sizePx={THUMB_SIZE_PX}
            params={Object.fromEntries(v.params.map((p) => [p.key, p.default]))}
          />
          <span className={styles.catalogItemLabel}>{t(v.labelKey)}</span>
        </button>
      ))}
      {filteredVisuals(catId).length === 0 ? (
        <span className={styles.catalogEmpty}>{t("configurationDialog.noVisual")}</span>
      ) : null}
    </div>
  );

  return (
    <Dialog
      title={title}
      onBackdropClick={props.onCancel}
      actions={
        <>
          <Button variant="discrete" onClick={props.onCancel}>
            {t("configurationDialog.cancel")}
          </Button>
          <Button onClick={handleSave} disabled={nameEditable && !elementName.trim()}>
            {t("configurationDialog.save")}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <div className={styles.fields}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t("configurationDialog.elementName")}</span>
            <input
              type="text"
              className={styles.elementNameInput}
              value={elementName}
              maxLength={100}
              disabled={!nameEditable}
              onChange={(e) => setElementName(e.target.value)}
            />
          </label>
          <div className={styles.fieldsRow}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("configurationDialog.name")}</span>
              <input
                type="text"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("configurationDialog.description")}</span>
              <textarea
                value={description}
                rows={2}
                maxLength={2000}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>
        </div>
        <div className={styles.field}>
          <div className={styles.visualRow}>
            <div className={styles.catalogCol}>
              <div className={styles.visualHeader}>
                <span className={styles.fieldLabel}>{t("configurationDialog.visual")}</span>
                <input
                  type="text"
                  className={styles.searchInput}
                  placeholder={t("configurationDialog.filterVisual")}
                  aria-label={t("configurationDialog.filterVisual")}
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                />
              </div>
              <HorizontalTabs
                key={categoryId}
                activeTab={Math.max(
                  0,
                  tabCategories.findIndex((c) => c.id === categoryId),
                )}
                onTabChange={(i) => setCategoryId(tabCategories[i]?.id ?? ALL_CATEGORIES)}
                tabs={tabCategories.map((c) => ({
                  name: t(c.labelKey),
                  ContentComponent: catalogGrid(c.id),
                }))}
              />
            </div>
            <div className={styles.previewCol}>
              <VisualPreview
                kind={props.kind}
                visualId={visualId}
                color={color}
                widthMm={Math.max(50, Math.round(widthMm))}
                heightMm={Math.max(50, Math.round(heightMm))}
                sizePx={PREVIEW_SIZE_PX}
                params={params}
              />
              <span className={styles.catalogDescription}>{t(selectedVisual.descriptionKey)}</span>
              <div className={styles.paramsBlock}>
                <div className={styles.paramsTable}>
                  {effectiveParams(selectedVisual).map((p) => (
                    <Fragment key={p.key}>
                      <span className={styles.fieldLabel}>{t(p.labelKey)}</span>
                      {p.type === "color" ? (
                        <input
                          type="color"
                          aria-label={t(p.labelKey)}
                          value={String(params[p.key] ?? p.default)}
                          onChange={(e) => setParam(p.key, e.target.value)}
                          className={styles.colorInput}
                        />
                      ) : (
                        <input
                          type="number"
                          aria-label={t(p.labelKey)}
                          min={p.min ?? 50}
                          step={50}
                          value={Number(params[p.key] ?? p.default)}
                          onChange={(e) => setParam(p.key, Number(e.target.value) || 0)}
                          className={styles.numberInput}
                        />
                      )}
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export default ConfigurationDialog;
