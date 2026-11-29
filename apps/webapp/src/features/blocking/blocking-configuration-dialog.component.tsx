import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "../../components/button.component";
import { Dialog } from "../../components/dialog.component";
import Select from "../../components/select.component";
import {
  DEFAULT_CHARACTER_VISUAL_ID,
  DEFAULT_PROP_VISUAL_ID,
  findVisual,
  visualsByCategory,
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
}

interface ConfigurationDialogProps {
  mode: "create" | "edit" | "add";
  kind: "prop" | "character";
  initial?: ConfigurationDialogValues;
  onSave: (values: ConfigurationDialogValues) => void;
  onCancel: () => void;
}

const PREVIEW_SIZE_PX = 180;

/**
 * Modal to create or edit an element configuration (#238): name, optional
 * description, a visual picked from the library (sorted by category), color
 * and dimensions, with an embedded canvas preview.
 */
export function ConfigurationDialog(props: ConfigurationDialogProps) {
  const { t } = useTranslation("blocking");
  const visuals = visualsByCategory(props.kind);
  const defaultVisual =
    findVisual(props.initial?.visualId ?? "") ??
    visuals.find(
      (v) =>
        v.id ===
        (props.kind === "character" ? DEFAULT_CHARACTER_VISUAL_ID : DEFAULT_PROP_VISUAL_ID),
    ) ??
    visuals[0];
  const [name, setName] = useState(props.initial?.name ?? "");
  const [description, setDescription] = useState(props.initial?.description ?? "");
  const [visualId, setVisualId] = useState(defaultVisual.id);
  const [color, setColor] = useState(props.initial?.color ?? defaultVisual.defaultColor);
  const [widthMm, setWidthMm] = useState(props.initial?.widthMm ?? defaultVisual.defaultWidthMm);
  const [heightMm, setHeightMm] = useState(
    props.initial?.heightMm ?? defaultVisual.defaultHeightMm,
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

  const handleVisualSelect = (id: string) => {
    const visual = findVisual(id);
    if (!visual) return;
    setVisualId(id);
    // adopt the visual's default color/dimensions
    setColor(visual.defaultColor);
    setWidthMm(visual.defaultWidthMm);
    setHeightMm(visual.defaultHeightMm);
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    props.onSave({
      name: trimmed,
      description: description.trim() ? description.trim() : undefined,
      visualId,
      color,
      widthMm: Math.max(50, Math.round(widthMm)),
      heightMm: Math.max(50, Math.round(heightMm)),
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
          <Button onClick={handleSave} disabled={!name.trim()}>
            {t("configurationDialog.save")}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <div className={styles.fields}>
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
            <Select
              rows={5}
              items={visuals.map((v) => ({
                id: v.id,
                label: t(v.labelKey),
                selected: v.id === visualId,
              }))}
              onSelect={handleVisualSelect}
            />
          </div>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t("configurationDialog.color")}</span>
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className={styles.colorInput}
            />
          </label>
          <div className={styles.dimsRow}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("configurationDialog.widthMm")}</span>
              <input
                type="number"
                min={50}
                step={50}
                value={widthMm}
                onChange={(e) => setWidthMm(Number(e.target.value) || 0)}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t("configurationDialog.heightMm")}</span>
              <input
                type="number"
                min={50}
                step={50}
                value={heightMm}
                onChange={(e) => setHeightMm(Number(e.target.value) || 0)}
              />
            </label>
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
