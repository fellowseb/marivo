import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import Combobox from "../../components/combobox.component";
import { Dialog } from "../../components/dialog.component";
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

const PREVIEW_SIZE_PX = 180;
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
 * description, a visual picked from the filterable 2D catalog (#247: search +
 * category filter + thumbnails), its data-driven parameters (colors,
 * dimensions) and an embedded canvas preview.
 */
export function ConfigurationDialog(props: ConfigurationDialogProps) {
  const { t } = useTranslation("blocking");
  const visuals = visualsByKind(props.kind);
  const defaultVisual =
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
    props.initial?.configuration.visualId ?? defaultVisual.id,
  );
  const [params, setParams] = useState<Record<string, string | number>>(() =>
    seedParams(
      findVisual(props.initial?.configuration.visualId ?? "") ?? defaultVisual,
      props.initial?.configuration,
    ),
  );
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<string>(ALL_CATEGORIES);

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

  const selectedVisual = findVisual(visualId) ?? defaultVisual;
  const colorParamKey = selectedVisual.params.find((p) => p.type === "color")?.key;
  const color = String(params[colorParamKey ?? "color"] ?? visualDefaultColor(selectedVisual));
  const widthMm = Number(params.widthMm ?? selectedVisual.defaultWidthMm);
  const heightMm = Number(params.heightMm ?? selectedVisual.defaultHeightMm);

  // categories available for this element kind
  const categories = useMemo(() => {
    const ids = new Set(visuals.map((v) => v.categoryId));
    return VISUAL_CATEGORIES.filter((c) => ids.has(c.id));
  }, [visuals]);

  // catalog filtered by category + free-text search on label & description
  const filteredVisuals = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return visuals.filter((v) => {
      if (categoryId !== ALL_CATEGORIES && v.categoryId !== categoryId) return false;
      if (!needle) return true;
      return (
        t(v.labelKey).toLowerCase().includes(needle) ||
        t(v.descriptionKey).toLowerCase().includes(needle)
      );
    });
  }, [visuals, categoryId, search, t]);

  const handleVisualSelect = (id: string) => {
    const visual = findVisual(id);
    if (!visual) return;
    setVisualId(id);
    // adopt the visual's default parameters
    setParams(seedParams(visual));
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

  return (
    <Dialog
      title={title}
      icon="staging"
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
              value={elementName}
              maxLength={100}
              disabled={!nameEditable}
              onChange={(e) => setElementName(e.target.value)}
            />
          </label>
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
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("configurationDialog.visual")}</span>
            <div className={styles.catalogToolbar}>
              <input
                type="text"
                className={styles.searchInput}
                placeholder={t("configurationDialog.searchVisual")}
                aria-label={t("configurationDialog.searchVisual")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Combobox
                ariaLabel={t("configurationDialog.category")}
                value={categoryId}
                onChange={setCategoryId}
                options={[
                  { id: ALL_CATEGORIES, label: t("visualCategories.all") },
                  ...categories.map((c) => ({ id: c.id, label: t(c.labelKey) })),
                ]}
              />
            </div>
            <div
              className={styles.catalogGrid}
              role="listbox"
              aria-label={t("configurationDialog.visual")}
            >
              {filteredVisuals.map((v) => (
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
                  />
                  <span className={styles.catalogItemLabel}>{t(v.labelKey)}</span>
                </button>
              ))}
              {filteredVisuals.length === 0 ? (
                <span className={styles.catalogEmpty}>{t("configurationDialog.noVisual")}</span>
              ) : null}
            </div>
            <span className={styles.catalogDescription}>{t(selectedVisual.descriptionKey)}</span>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("configurationDialog.parameters")}</span>
            <div className={styles.paramsRow}>
              {effectiveParams(selectedVisual).map((p) =>
                p.type === "color" ? (
                  <label key={p.key} className={styles.paramField}>
                    <span className={styles.fieldLabel}>{t(p.labelKey)}</span>
                    <input
                      type="color"
                      value={String(params[p.key] ?? p.default)}
                      onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                      className={styles.colorInput}
                    />
                  </label>
                ) : (
                  <label key={p.key} className={styles.paramField}>
                    <span className={styles.fieldLabel}>{t(p.labelKey)}</span>
                    <input
                      type="number"
                      min={p.min ?? 50}
                      step={50}
                      value={Number(params[p.key] ?? p.default)}
                      onChange={(e) =>
                        setParams((prev) => ({ ...prev, [p.key]: Number(e.target.value) || 0 }))
                      }
                    />
                  </label>
                ),
              )}
            </div>
          </div>
        </div>
        <div className={styles.preview}>
          <VisualPreview
            kind={props.kind}
            visualId={visualId}
            color={color}
            widthMm={Math.max(50, Math.round(widthMm))}
            heightMm={Math.max(50, Math.round(heightMm))}
            sizePx={PREVIEW_SIZE_PX}
          />
        </div>
      </div>
    </Dialog>
  );
}

export default ConfigurationDialog;
