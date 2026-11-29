/**
 * Library of 2D visuals for element configurations (#238), sorted by
 * category. A visual id is persisted on the configuration (`visualId`);
 * the canvas renders the matching glyph. Labels are i18n keys under
 * `visuals.*` in the blocking locale.
 */
export type VisualCategory = "prop" | "character";

/** character accessories layered on top of the base top-view marker */
export type CharacterAccessory = "wig" | "scarf" | "hat" | "dress" | "weddingDress";

export interface VisualLibraryItem {
  id: string;
  category: VisualCategory;
  /** i18n key under `visuals.*` in blocking.json */
  labelKey: string;
  accessory?: CharacterAccessory;
  defaultColor: string;
  defaultWidthMm: number;
  defaultHeightMm: number;
}

export const VISUAL_LIBRARY: VisualLibraryItem[] = [
  // props
  {
    id: "prop-rect",
    category: "prop",
    labelKey: "visuals.propRect",
    defaultColor: "#f97316",
    defaultWidthMm: 800,
    defaultHeightMm: 600,
  },
  {
    id: "prop-table",
    category: "prop",
    labelKey: "visuals.propTable",
    defaultColor: "#8b5a2b",
    defaultWidthMm: 3000,
    defaultHeightMm: 1000,
  },
  {
    id: "prop-table-folded",
    category: "prop",
    labelKey: "visuals.propTableFolded",
    defaultColor: "#8b5a2b",
    defaultWidthMm: 1000,
    defaultHeightMm: 1000,
  },
  {
    id: "prop-chair",
    category: "prop",
    labelKey: "visuals.propChair",
    defaultColor: "#92400e",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "prop-candelabra",
    category: "prop",
    labelKey: "visuals.propCandelabra",
    defaultColor: "#eab308",
    defaultWidthMm: 400,
    defaultHeightMm: 400,
  },
  // characters: base top-view marker + costume accessories
  {
    id: "character-base",
    category: "character",
    labelKey: "visuals.characterBase",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-wig",
    category: "character",
    labelKey: "visuals.characterWig",
    accessory: "wig",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-scarf",
    category: "character",
    labelKey: "visuals.characterScarf",
    accessory: "scarf",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-hat",
    category: "character",
    labelKey: "visuals.characterHat",
    accessory: "hat",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-dress",
    category: "character",
    labelKey: "visuals.characterDress",
    accessory: "dress",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-wedding-dress",
    category: "character",
    labelKey: "visuals.characterWeddingDress",
    accessory: "weddingDress",
    defaultColor: "#3b82f6",
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
];

export const DEFAULT_PROP_VISUAL_ID = "prop-rect";
export const DEFAULT_CHARACTER_VISUAL_ID = "character-base";

export function visualsByCategory(category: VisualCategory): VisualLibraryItem[] {
  return VISUAL_LIBRARY.filter((v) => v.category === category);
}

export function findVisual(id: string): VisualLibraryItem | undefined {
  return VISUAL_LIBRARY.find((v) => v.id === id);
}
