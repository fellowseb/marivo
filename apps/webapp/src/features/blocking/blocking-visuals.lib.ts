/**
 * Catalog (collection) of 2D visuals for element configurations (#238, #247).
 * Each item belongs to a catalog category and exposes data-driven parameters
 * (colors, dimensions) editable in the configuration dialog. `visualId` is
 * persisted on the configuration; the canvas renders the matching glyph.
 * Labels/descriptions are i18n keys under `visuals.*` / `visualCategories.*`
 * in the blocking locale.
 */

export type VisualKind = "prop" | "character";

export interface VisualCategory {
  id: string;
  /** i18n key under `visualCategories.*` in blocking.json */
  labelKey: string;
}

export const VISUAL_CATEGORIES: VisualCategory[] = [
  { id: "generic", labelKey: "visualCategories.generic" },
  { id: "furniture", labelKey: "visualCategories.furniture" },
  { id: "carpets", labelKey: "visualCategories.carpets" },
  { id: "luminaires", labelKey: "visualCategories.luminaires" },
  { id: "plants", labelKey: "visualCategories.plants" },
  { id: "costumes", labelKey: "visualCategories.costumes" },
];

/** Data-driven editable parameter of a catalog item. */
export interface VisualParameter {
  key: string;
  labelKey: string;
  type: "color" | "mm";
  default: string | number;
  min?: number;
  max?: number;
}

/** character accessories layered on top of the base top-view marker */
export type CharacterAccessory = "wig" | "scarf" | "hat" | "dress" | "weddingDress";

export interface VisualLibraryItem {
  id: string;
  /** which element kind this visual applies to (prop or character) */
  kind: VisualKind;
  categoryId: string;
  /** i18n key under `visuals.*` in blocking.json */
  labelKey: string;
  /** i18n key under `visuals.*` (description) in blocking.json */
  descriptionKey: string;
  accessory?: CharacterAccessory;
  /** editable parameters; the first color param is the item's main color */
  params: VisualParameter[];
  defaultWidthMm: number;
  defaultHeightMm: number;
}

const colorParam = (key: string, labelKey: string, def: string): VisualParameter => ({
  key,
  labelKey,
  type: "color",
  default: def,
});
const mmParam = (key: string, labelKey: string, def: number): VisualParameter => ({
  key,
  labelKey,
  type: "mm",
  default: def,
  min: 50,
});

export const VISUAL_LIBRARY: VisualLibraryItem[] = [
  // generic shapes
  {
    id: "prop-rect",
    kind: "prop",
    categoryId: "generic",
    labelKey: "visuals.propRect",
    descriptionKey: "visuals.propRectDesc",
    params: [colorParam("color", "visuals.paramColor", "#f97316")],
    defaultWidthMm: 800,
    defaultHeightMm: 600,
  },
  {
    id: "prop-circle",
    kind: "prop",
    categoryId: "generic",
    labelKey: "visuals.propCircle",
    descriptionKey: "visuals.propCircleDesc",
    params: [colorParam("color", "visuals.paramColor", "#8b5cf6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  // furniture
  {
    id: "prop-table",
    kind: "prop",
    categoryId: "furniture",
    labelKey: "visuals.propTable",
    descriptionKey: "visuals.propTableDesc",
    params: [
      colorParam("color", "visuals.paramWood", "#8b5a2b"),
      mmParam("widthMm", "visuals.paramWidth", 3000),
      mmParam("heightMm", "visuals.paramHeight", 1000),
    ],
    defaultWidthMm: 3000,
    defaultHeightMm: 1000,
  },
  {
    id: "prop-table-folded",
    kind: "prop",
    categoryId: "furniture",
    labelKey: "visuals.propTableFolded",
    descriptionKey: "visuals.propTableFoldedDesc",
    params: [
      colorParam("color", "visuals.paramWood", "#8b5a2b"),
      mmParam("widthMm", "visuals.paramWidth", 1000),
      mmParam("heightMm", "visuals.paramHeight", 1000),
    ],
    defaultWidthMm: 1000,
    defaultHeightMm: 1000,
  },
  {
    id: "prop-chair",
    kind: "prop",
    categoryId: "furniture",
    labelKey: "visuals.propChair",
    descriptionKey: "visuals.propChairDesc",
    params: [
      colorParam("color", "visuals.paramWood", "#92400e"),
      colorParam("fabric", "visuals.paramFabric", "#b91c1c"),
    ],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  // carpets & rugs
  {
    id: "prop-rug",
    kind: "prop",
    categoryId: "carpets",
    labelKey: "visuals.propRug",
    descriptionKey: "visuals.propRugDesc",
    params: [
      colorParam("color", "visuals.paramColor", "#7c2d12"),
      colorParam("border", "visuals.paramBorder", "#fbbf24"),
    ],
    defaultWidthMm: 2000,
    defaultHeightMm: 1200,
  },
  // luminaires
  {
    id: "prop-candelabra",
    kind: "prop",
    categoryId: "luminaires",
    labelKey: "visuals.propCandelabra",
    descriptionKey: "visuals.propCandelabraDesc",
    params: [colorParam("color", "visuals.paramMetal", "#eab308")],
    defaultWidthMm: 400,
    defaultHeightMm: 400,
  },
  {
    id: "prop-floor-lamp",
    kind: "prop",
    categoryId: "luminaires",
    labelKey: "visuals.propFloorLamp",
    descriptionKey: "visuals.propFloorLampDesc",
    params: [
      colorParam("color", "visuals.paramMetal", "#374151"),
      colorParam("shade", "visuals.paramShade", "#fef3c7"),
    ],
    defaultWidthMm: 400,
    defaultHeightMm: 1600,
  },
  // plants
  {
    id: "prop-plant",
    kind: "prop",
    categoryId: "plants",
    labelKey: "visuals.propPlant",
    descriptionKey: "visuals.propPlantDesc",
    params: [
      colorParam("color", "visuals.paramFoliage", "#16a34a"),
      colorParam("pot", "visuals.paramPot", "#9a3412"),
    ],
    defaultWidthMm: 500,
    defaultHeightMm: 500,
  },
  // character top-view markers + costume accessories
  {
    id: "character-base",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterBase",
    descriptionKey: "visuals.characterBaseDesc",
    params: [colorParam("color", "visuals.paramColor", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-wig",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterWig",
    descriptionKey: "visuals.characterWigDesc",
    accessory: "wig",
    params: [colorParam("color", "visuals.paramCostume", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-scarf",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterScarf",
    descriptionKey: "visuals.characterScarfDesc",
    accessory: "scarf",
    params: [colorParam("color", "visuals.paramCostume", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-hat",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterHat",
    descriptionKey: "visuals.characterHatDesc",
    accessory: "hat",
    params: [colorParam("color", "visuals.paramCostume", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-dress",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterDress",
    descriptionKey: "visuals.characterDressDesc",
    accessory: "dress",
    params: [colorParam("color", "visuals.paramCostume", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
  {
    id: "character-wedding-dress",
    kind: "character",
    categoryId: "costumes",
    labelKey: "visuals.characterWeddingDress",
    descriptionKey: "visuals.characterWeddingDressDesc",
    accessory: "weddingDress",
    params: [colorParam("color", "visuals.paramCostume", "#3b82f6")],
    defaultWidthMm: 600,
    defaultHeightMm: 600,
  },
];

export const DEFAULT_PROP_VISUAL_ID = "prop-rect";
export const DEFAULT_CHARACTER_VISUAL_ID = "character-base";

export function visualsByKind(kind: VisualKind): VisualLibraryItem[] {
  return VISUAL_LIBRARY.filter((v) => v.kind === kind);
}

export function visualsByCategoryId(categoryId: string): VisualLibraryItem[] {
  return VISUAL_LIBRARY.filter((v) => v.categoryId === categoryId);
}

export function findVisual(id: string): VisualLibraryItem | undefined {
  return VISUAL_LIBRARY.find((v) => v.id === id);
}

/** main color of a visual (first color parameter) */
export function visualDefaultColor(visual: VisualLibraryItem): string {
  const p = visual.params.find((p) => p.type === "color");
  return typeof p?.default === "string" ? p.default : "#f97316";
}
