import type {
  ElementConfiguration,
  FloorplanWall,
  PlanFloorplan,
  PlanObject,
  StageElement,
  StageOpening,
  StagePlanState,
} from "./stage-plan.models";
import { DEFAULT_CHARACTER_VISUAL_ID, DEFAULT_PROP_VISUAL_ID } from "./blocking-visuals.lib";
import type { LineTimingOverride, Pose, Track } from "./blocking.models";

/**
 * Default plan size: 7 m wide x 7 m deep = 7 m x 5 m playing area plus a
 * 2 m audience strip, integer millimeters (#208 model).
 */
export const DEFAULT_PLAN_DIMENSIONS_MM = { width: 7_000, height: 7_000 };

/** Default background geometry: wall thickness (10 cm), audience strip, armchairs. */
export const WALL_THICKNESS_MM = 100;
export const AUDIENCE_DEPTH_MM = 2_000;
export const ARMCHAIR_ROWS = 3;
export const ARMCHAIR_SIZE_MM = { width: 600, height: 450 };
export const ARMCHAIR_PITCH_MM = 800; // horizontal center-to-center
export const ARMCHAIR_ROW_PITCH_MM = 550; // vertical center-to-center
/** Aisle between the stage-front line and the first row of seats. */
export const AUDIENCE_GAP_MM = 400;

/** Stage depth = plan height minus the audience strip at the front (downstage). */
export function stageDepthMm(heightMm: number): number {
  return heightMm - AUDIENCE_DEPTH_MM;
}

/**
 * Default floor plan (#330): center-line walls at the back and on both sides
 * (the downstage edge is open visually, but the stage-front line closes the
 * topology so the stage area is a derived area that can carry a floor
 * material), then 3 rows of spectator armchairs in the audience area.
 */
export function createDefaultFloorplan(dims: { width: number; height: number }): PlanFloorplan {
  const { width, height } = dims;
  const depth = stageDepthMm(height);
  const t = WALL_THICKNESS_MM;
  const half = t / 2;
  const wall = (
    id: string,
    a: { x: number; y: number },
    b: { x: number; y: number },
    role?: string,
  ): FloorplanWall => ({
    id,
    a,
    b,
    thickness: t,
    data: {
      semantics: { type: role === "stageFront" ? "generic" : "wall" },
      ...(role ? { style: { role } } : {}),
    },
  });
  // Butt joints at the corners: each wall spans between the center-lines of
  // its neighbours, so endpoints weld without crossings.
  const walls: FloorplanWall[] = [
    wall("wall-back", { x: half, y: half }, { x: width - half, y: half }),
    wall("wall-left", { x: half, y: half }, { x: half, y: depth }),
    wall("wall-right", { x: width - half, y: half }, { x: width - half, y: depth }),
    wall("stage-front", { x: half, y: depth }, { x: width - half, y: depth }, "stageFront"),
  ];
  const objects: PlanObject[] = [];
  let n = 0;
  for (let row = 0; row < ARMCHAIR_ROWS; row++) {
    const yMm = depth + AUDIENCE_GAP_MM + row * ARMCHAIR_ROW_PITCH_MM;
    for (let xMm = 400; xMm + ARMCHAIR_SIZE_MM.width <= width - 400; xMm += ARMCHAIR_PITCH_MM) {
      objects.push({
        id: `armchair-${n++}`,
        kind: "seat",
        xMm,
        yMm,
        widthMm: ARMCHAIR_SIZE_MM.width,
        heightMm: ARMCHAIR_SIZE_MM.height,
      });
    }
  }
  return {
    version: 1,
    walls,
    // the derived stage area, flagged as stage with its front edge (#356);
    // the package re-matches it to the derived room by shared boundary walls
    areas: [
      {
        id: "stage-area",
        wallIds: walls.map((w) => w.id),
        data: { name: "Stage", isStage: true, frontWallId: "stage-front" },
      },
    ],
    objects,
  };
}

/** Stage snap grid in millimeters (25 cm). The 500 ms grid is timeline-only. */
export const DEFAULT_STAGE_GRID_MM = 250;

/** Default footprint of a character marker / a free-form prop, in mm (600mm diameter). */
export const CHARACTER_RADIUS_MM = 300;
export const PROP_DEFAULT_SIZE_MM = { width: 800, height: 600 };

/** Max number of undo steps kept. */
export const HISTORY_LIMIT = 100;

/** Name of the plan auto-created client-side when the play has none yet. */
export const DEFAULT_PLAN_NAME = "Blocking";

export function createEmptyStagePlanState(name: string): StagePlanState {
  return {
    schemaVersion: 2,
    plan: {
      name,
      dimensionsMm: { ...DEFAULT_PLAN_DIMENSIONS_MM },
      floorplan: createDefaultFloorplan(DEFAULT_PLAN_DIMENSIONS_MM),
    },
    elements: [],
    groups: [],
  };
}

/** Snap an integer-mm value to the pixel grid (stage snap, not the timeline grid). */
export function snapMmToGrid(valueMm: number, gridMm: number): number {
  if (gridMm <= 0) return Math.max(0, Math.round(valueMm));
  return Math.max(0, Math.round(valueMm / gridMm) * gridMm);
}

/**
 * Snap-grid overlay lines (in mm, as [x1, y1, x2, y2] point arrays) covering a
 * plan rect, for the 2D view's "Show grid" toggle (#312).
 */
export function gridLinePoints(widthMm: number, heightMm: number, gridMm: number): number[][] {
  if (gridMm <= 0 || widthMm <= 0 || heightMm <= 0) return [];
  const lines: number[][] = [];
  for (let x = 0; x <= widthMm; x += gridMm) lines.push([x, 0, x, heightMm]);
  for (let y = 0; y <= heightMm; y += gridMm) lines.push([0, y, widthMm, y]);
  return lines;
}

/** Fit scale (px per mm) so the plan fits a CSS box, preserving aspect ratio. */
export function fitScalePxPerMm(
  dims: { width: number; height: number },
  cssWidth: number,
  cssHeight: number,
): number {
  if (dims.width <= 0 || dims.height <= 0 || cssWidth <= 0 || cssHeight <= 0) return 1;
  return Math.min(cssWidth / dims.width, cssHeight / dims.height);
}

export interface SceneBoundsMm {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Minimal wall shape needed for bounds: both the persisted and package walls match. */
export interface BoundsWall {
  a: { x: number; y: number };
  b: { x: number; y: number };
  thickness: number;
}

/** Minimal floorplan object shape needed for bounds. */
export interface BoundsObject {
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg?: number;
}

/**
 * Bounding box of everything rendered on a stage view (#360): the plan
 * rectangle unioned with the floorplan walls (thickness included) and
 * objects (rotation-aware), and the placed elements (active configuration
 * footprint, rotation around the center pose). Off-stage elements
 * (onStage === false) are excluded, and so are playhead-only pose overrides
 * (poseByElement) so playback never rescales the view. Used to fit the
 * viewer so that no item is cut off — the reframe button restores this fit.
 */
export function contentBoundsMm(
  dims: { width: number; height: number },
  walls: readonly BoundsWall[],
  objects: readonly BoundsObject[],
  elements: readonly StageElement[],
): SceneBoundsMm {
  const { width, height } = dims;
  let minX = 0;
  let minY = 0;
  let maxX = width;
  let maxY = height;
  const grow = (x0: number, y0: number, x1: number, y1: number) => {
    minX = Math.min(minX, x0);
    minY = Math.min(minY, y0);
    maxX = Math.max(maxX, x1);
    maxY = Math.max(maxY, y1);
  };
  for (const w of walls) {
    const t = w.thickness / 2;
    grow(
      Math.min(w.a.x, w.b.x) - t,
      Math.min(w.a.y, w.b.y) - t,
      Math.max(w.a.x, w.b.x) + t,
      Math.max(w.a.y, w.b.y) + t,
    );
  }
  for (const o of objects) {
    // objects render at (xMm, yMm) with rotation around that origin and the
    // footprint extending +width/+height: rotate the four corners exactly
    const rot = ((o.rotationDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (const [cx, cy] of [
      [0, 0],
      [o.widthMm, 0],
      [o.widthMm, o.heightMm],
      [0, o.heightMm],
    ]) {
      const rx = o.xMm + cx * cos - cy * sin;
      const ry = o.yMm + cx * sin + cy * cos;
      grow(rx, ry, rx, ry);
    }
  }
  for (const el of elements) {
    if (el.onStage === false) continue;
    const cfg = activeConfiguration(el);
    const w = cfg?.widthMm ?? el.widthMm ?? 800;
    const h = cfg?.heightMm ?? el.heightMm ?? 600;
    // elements rotate around their CENTER pose: rotation-aware half extents
    const rot = ((el.rotationDeg ?? 0) * Math.PI) / 180;
    const hx = Math.abs((w / 2) * Math.cos(rot)) + Math.abs((h / 2) * Math.sin(rot));
    const hy = Math.abs((w / 2) * Math.sin(rot)) + Math.abs((h / 2) * Math.cos(rot));
    grow(el.xMm - hx, el.yMm - hy, el.xMm + hx, el.yMm + hy);
  }
  return { minX, minY, maxX, maxY };
}

/** Content bounds of a whole stage plan state (#360). */
export function sceneBoundsMm(state: StagePlanState): SceneBoundsMm {
  return contentBoundsMm(
    state.plan.dimensionsMm,
    state.plan.floorplan.walls,
    state.plan.floorplan.objects,
    state.elements,
  );
}

export function findElement(state: StagePlanState, id: string): StageElement | undefined {
  return state.elements.find((el) => el.id === id);
}

/** Current 2D pose of an element (#249 movement cues). */
export function poseOf(el: StageElement): Pose {
  return { xMm: el.xMm, yMm: el.yMm, rotationDeg: el.rotationDeg ?? 0 };
}

/** Replace the whole persisted track list (#249). */
export function setTracks(state: StagePlanState, tracks: Track[]): StagePlanState {
  return { ...state, tracks };
}

/** Insert or replace one track in the persisted track list (#249). */
export function updateTrack(state: StagePlanState, track: Track): StagePlanState {
  const tracks = [...(state.tracks ?? [])];
  const i = tracks.findIndex((t) => t.id === track.id);
  if (i >= 0) tracks[i] = track;
  else tracks.push(track);
  return { ...state, tracks };
}

/**
 * Remove a cue from its track (#249); the track itself is dropped when it
 * becomes empty (empty tracks are hidden by default anyway).
 */
export function removeCue(state: StagePlanState, cueId: string): StagePlanState {
  const tracks = (state.tracks ?? [])
    .map((track) =>
      track.cues.some((c) => c.id === cueId)
        ? { ...track, cues: track.cues.filter((c) => c.id !== cueId) }
        : track,
    )
    .filter((track) => track.cues.length > 0);
  return { ...state, tracks };
}

/**
 * Set or clear the persisted timing override of one script line (#211):
 * `lineTimings` drives the derived lineAudio cue's timingSource and, for
 * manual cues, its startMs/durationMs.
 */
export function setLineTiming(
  state: StagePlanState,
  lineId: string,
  override: LineTimingOverride | null,
): StagePlanState {
  const lineTimings: NonNullable<StagePlanState["lineTimings"]> = { ...state.lineTimings };
  if (override === null) delete lineTimings[lineId];
  else lineTimings[lineId] = override;
  return { ...state, lineTimings };
}

/** Default name of the auto-created configuration for script characters (#238). */
export const DEFAULT_CHARACTER_CONFIG_NAME = "Main costume";
/** Default name of the configuration created with a new prop (#238). */
export const DEFAULT_PROP_CONFIG_NAME = "Default configuration";

export function createConfiguration(input: {
  name: string;
  description?: string;
  visualId: string;
  color?: string;
  widthMm: number;
  heightMm: number;
  /** data-driven catalog parameters (#247) */
  params?: Record<string, string | number>;
}): ElementConfiguration {
  return { id: `cfg-${crypto.randomUUID()}`, ...input };
}

/**
 * The configuration currently driving the element's 2D representation (#238):
 * the active one, or the first when none is marked active.
 */
export function activeConfiguration(el: StageElement): ElementConfiguration | undefined {
  const configs = el.configurations ?? [];
  if (configs.length === 0) return undefined;
  return configs.find((c) => c.id === el.activeConfigurationId) ?? configs[0];
}

/** Legacy elements (persisted before #238) get one default configuration. */
export function ensureElementConfiguration(
  el: StageElement,
  fallback: { name: string; visualId: string; color?: string; widthMm: number; heightMm: number },
): StageElement {
  if (el.configurations && el.configurations.length > 0) return el;
  const cfg = createConfiguration(fallback);
  return {
    ...el,
    configurations: [cfg],
    activeConfigurationId: cfg.id,
    widthMm: fallback.widthMm,
    heightMm: fallback.heightMm,
    color: fallback.color ?? el.color,
  };
}

/** Migrate a whole plan state: every element gets at least one configuration. */
export function ensureStateConfigurations(state: StagePlanState): StagePlanState {
  let changed = false;
  const elements = state.elements.map((el) => {
    const fallback =
      el.kind === "character"
        ? {
            name: DEFAULT_CHARACTER_CONFIG_NAME,
            visualId: DEFAULT_CHARACTER_VISUAL_ID,
            widthMm: el.widthMm ?? CHARACTER_RADIUS_MM * 2,
            heightMm: el.heightMm ?? CHARACTER_RADIUS_MM * 2,
          }
        : {
            name: DEFAULT_PROP_CONFIG_NAME,
            visualId: DEFAULT_PROP_VISUAL_ID,
            color: el.color,
            widthMm: el.widthMm ?? PROP_DEFAULT_SIZE_MM.width,
            heightMm: el.heightMm ?? PROP_DEFAULT_SIZE_MM.height,
          };
    const next = ensureElementConfiguration(el, fallback);
    if (next !== el) changed = true;
    return next;
  });
  return changed ? { ...state, elements } : state;
}

/** Append a configuration; the first one becomes the active one. */
export function addConfiguration(
  state: StagePlanState,
  elementId: string,
  config: ElementConfiguration,
): StagePlanState {
  return {
    ...state,
    elements: state.elements.map((el) => {
      if (el.id !== elementId) return el;
      const configurations = [...(el.configurations ?? []), config];
      if (configurations.length === 1) {
        // first configuration: it becomes active and drives dims/color
        return {
          ...el,
          configurations,
          activeConfigurationId: config.id,
          widthMm: config.widthMm,
          heightMm: config.heightMm,
          color: config.color ?? el.color,
        };
      }
      return { ...el, configurations };
    }),
  };
}

/** Update a configuration in place; if it is active, the element adopts the new dims/color (#238). */
export function updateConfiguration(
  state: StagePlanState,
  elementId: string,
  configurationId: string,
  patch: Partial<Omit<ElementConfiguration, "id">>,
): StagePlanState {
  let changed = false;
  const elements = state.elements.map((el) => {
    if (el.id !== elementId) return el;
    if (!(el.configurations ?? []).some((c) => c.id === configurationId)) return el;
    const configurations = (el.configurations ?? []).map((c) =>
      c.id === configurationId ? { ...c, ...patch, id: c.id } : c,
    );
    changed = true;
    const cfg = configurations.find((c) => c.id === configurationId)!;
    if (el.activeConfigurationId === configurationId) {
      return {
        ...el,
        configurations,
        widthMm: cfg.widthMm,
        heightMm: cfg.heightMm,
        color: cfg.color ?? el.color,
      };
    }
    return { ...el, configurations };
  });
  return changed ? { ...state, elements } : state;
}

/**
 * Remove a configuration (#238). At least one configuration must remain; if
 * the removed one was active, the first remaining becomes active and drives
 * the element's dimensions/color.
 */
export function removeConfiguration(
  state: StagePlanState,
  elementId: string,
  configurationId: string,
): StagePlanState {
  let changed = false;
  const elements = state.elements.map((el) => {
    if (el.id !== elementId) return el;
    const configurations = (el.configurations ?? []).filter((c) => c.id !== configurationId);
    if (configurations.length === (el.configurations ?? []).length) return el;
    if (configurations.length === 0) return el; // keep at least one
    changed = true;
    const activeId =
      el.activeConfigurationId === configurationId
        ? configurations[0].id
        : (el.activeConfigurationId ?? configurations[0].id);
    const cfg = configurations.find((c) => c.id === activeId) ?? configurations[0];
    return {
      ...el,
      configurations,
      activeConfigurationId: cfg.id,
      widthMm: cfg.widthMm,
      heightMm: cfg.heightMm,
      color: cfg.color ?? el.color,
    };
  });
  return changed ? { ...state, elements } : state;
}

/** Switch the active configuration; the element adopts its dimensions/color. */
export function setActiveConfiguration(
  state: StagePlanState,
  elementId: string,
  configurationId: string,
): StagePlanState {
  let changed = false;
  const elements = state.elements.map((el) => {
    if (el.id !== elementId) return el;
    const cfg = (el.configurations ?? []).find((c) => c.id === configurationId);
    if (!cfg) return el;
    changed = true;
    return {
      ...el,
      activeConfigurationId: cfg.id,
      widthMm: cfg.widthMm,
      heightMm: cfg.heightMm,
      color: cfg.color ?? el.color,
    };
  });
  return changed ? { ...state, elements } : state;
}

export function elementsOfLayer(state: StagePlanState, layer: StageElement["layer"]) {
  return state.elements.filter((el) => el.layer === layer);
}

export function addElement(state: StagePlanState, el: StageElement): StagePlanState {
  return { ...state, elements: [...state.elements, el] };
}

/** The persisted model is integer millimeters — enforce it on every write. */
const intMm = (v: number) => Math.max(0, Math.round(v));

export function updateElement(
  state: StagePlanState,
  id: string,
  patch: Partial<StageElement>,
): StagePlanState {
  return {
    ...state,
    elements: state.elements.map((el) => {
      if (el.id !== id) return el;
      const next = { ...el, ...patch, id: el.id };
      // drag/transform handlers can produce float mm (e.g. center minus half
      // of an odd width) — the API schema rejects non-int, so round here
      for (const key of ["xMm", "yMm", "widthMm", "heightMm"] as const) {
        const v = next[key];
        if (typeof v === "number") next[key] = intMm(v) as never;
      }
      if (typeof next.rotationDeg === "number") next.rotationDeg = Math.round(next.rotationDeg);
      return next;
    }),
  };
}

/** Move an element, optionally snapping to the stage grid. */
export function moveElement(
  state: StagePlanState,
  id: string,
  xMm: number,
  yMm: number,
  gridMm: number,
): StagePlanState {
  return updateElement(state, id, {
    xMm: snapMmToGrid(xMm, gridMm),
    yMm: snapMmToGrid(yMm, gridMm),
  });
}

export function setRotation(
  state: StagePlanState,
  id: string,
  rotationDeg: number,
): StagePlanState {
  return updateElement(state, id, { rotationDeg: Math.round(rotationDeg) });
}

export function resizeElement(
  state: StagePlanState,
  id: string,
  widthMm: number,
  heightMm: number,
  gridMm: number,
): StagePlanState {
  return updateElement(state, id, {
    widthMm: Math.max(gridMm, snapMmToGrid(widthMm, gridMm)),
    heightMm: Math.max(gridMm, snapMmToGrid(heightMm, gridMm)),
  });
}

/**
 * Z-order move within the element's layer (#238): swaps with the adjacent
 * element of the same layer, so e.g. a chair can go beneath a table. The
 * canvas renders layers in array order (later = on top).
 */
export function moveElementOrder(
  state: StagePlanState,
  id: string,
  direction: -1 | 1,
): StagePlanState {
  const idx = state.elements.findIndex((el) => el.id === id);
  if (idx === -1) return state;
  const el = state.elements[idx];
  let j = idx + direction;
  while (j >= 0 && j < state.elements.length && state.elements[j].layer !== el.layer) {
    j += direction;
  }
  if (j < 0 || j >= state.elements.length) return state;
  const elements = [...state.elements];
  [elements[idx], elements[j]] = [elements[j], elements[idx]];
  return { ...state, elements };
}

/** Whether the element can move one step up/down within its layer. */
export function canMoveElementOrder(state: StagePlanState, id: string, direction: -1 | 1): boolean {
  const idx = state.elements.findIndex((el) => el.id === id);
  if (idx === -1) return false;
  const layer = state.elements[idx].layer;
  let j = idx + direction;
  while (j >= 0 && j < state.elements.length && state.elements[j].layer !== layer) {
    j += direction;
  }
  return j >= 0 && j < state.elements.length;
}

/**
 * Flag an element as on/off stage (#238). Off-stage elements stay in the
 * list but are not rendered in the 2D view — the prop equivalent of a
 * script character without a marker.
 */
export function setOnStage(state: StagePlanState, id: string, onStage: boolean): StagePlanState {
  let changed = false;
  const elements = state.elements.map((el) => {
    if (el.id !== id) return el;
    if ((el.onStage ?? true) === onStage) return el;
    changed = true;
    return { ...el, onStage };
  });
  return changed ? { ...state, elements } : state;
}

/** Elements of a kind that are not on the 2D stage. */
export function missingElements(state: StagePlanState, kind: StageElement["kind"]): StageElement[] {
  return state.elements.filter((el) => el.kind === kind && el.onStage === false);
}

/** Remove an element, its group memberships and any parent links to it. */
export function removeElement(state: StagePlanState, id: string): StagePlanState {
  return {
    ...state,
    elements: state.elements
      .filter((el) => el.id !== id)
      .map((el) => (el.parentId === id ? { ...el, parentId: null } : el)),
    groups: (state.groups ?? [])
      .map((g) => ({ ...g, elementIds: g.elementIds.filter((eid) => eid !== id) }))
      .filter((g) => g.elementIds.length > 0),
  };
}

export interface ScriptCharacter {
  id: string;
  label: string;
}

/** Characters of the script that have no marker on stage yet. */
export function missingCharacters(
  state: StagePlanState,
  characters: ScriptCharacter[],
): ScriptCharacter[] {
  const onStage = new Set(
    state.elements.filter((el) => el.kind === "character").map((el) => el.refId),
  );
  return characters.filter((c) => !onStage.has(c.id));
}

/**
 * Place every script character that has no marker yet, spread on a row
 * downstage (bottom of the stage, y down). Existing placements are kept.
 */
export function ensureCharactersOnStage(
  state: StagePlanState,
  characters: ScriptCharacter[],
): StagePlanState {
  const missing = missingCharacters(state, characters);
  if (missing.length === 0) return state;
  const { width, height } = state.plan.dimensionsMm;
  // downstage row, upstage of the front wall / audience strip
  const rowY = Math.round(stageDepthMm(height) * 0.75);
  const step = Math.round(width / (missing.length + 1));
  let next = state;
  missing.forEach((c, i) => {
    next = addElement(next, characterElement(c, Math.round(step * (i + 1)), rowY));
  });
  return next;
}

/** Character marker element with its default "Main costume" configuration (#238). */
function characterElement(
  c: ScriptCharacter,
  xMm: number,
  yMm: number,
  config?: ElementConfiguration,
): StageElement {
  const cfg =
    config ??
    createConfiguration({
      name: DEFAULT_CHARACTER_CONFIG_NAME,
      visualId: DEFAULT_CHARACTER_VISUAL_ID,
      widthMm: CHARACTER_RADIUS_MM * 2,
      heightMm: CHARACTER_RADIUS_MM * 2,
    });
  return {
    id: `char-${c.id}`,
    kind: "character",
    refId: c.id,
    label: c.label,
    parentId: null,
    xMm,
    yMm,
    widthMm: cfg.widthMm,
    heightMm: cfg.heightMm,
    layer: "characters",
    configurations: [cfg],
    activeConfigurationId: cfg.id,
  };
}

export function createProp(
  state: StagePlanState,
  label: string,
  gridMm: number,
  config?: ElementConfiguration,
  /** placement point (element center); defaults to the plan center */
  at?: { xMm: number; yMm: number },
): StagePlanState {
  const { width, height } = state.plan.dimensionsMm;
  const cfg =
    config ??
    createConfiguration({
      name: DEFAULT_PROP_CONFIG_NAME,
      visualId: DEFAULT_PROP_VISUAL_ID,
      widthMm: PROP_DEFAULT_SIZE_MM.width,
      heightMm: PROP_DEFAULT_SIZE_MM.height,
    });
  const el: StageElement = {
    id: `prop-${crypto.randomUUID()}`,
    kind: "prop",
    label,
    parentId: null,
    xMm: snapMmToGrid(Math.round(at?.xMm ?? width / 2), gridMm),
    yMm: snapMmToGrid(Math.round(at?.yMm ?? height / 2), gridMm),
    widthMm: cfg.widthMm,
    heightMm: cfg.heightMm,
    layer: "props",
    configurations: [cfg],
    activeConfigurationId: cfg.id,
  };
  return addElement(state, el);
}

/** Group elements under a shared parent so transforms apply to the group (#208). */
export function createGroup(state: StagePlanState, elementIds: string[]): StagePlanState {
  const id = `group-${crypto.randomUUID()}`;
  return {
    ...state,
    elements: state.elements.map((el) =>
      elementIds.includes(el.id) ? { ...el, parentId: id } : el,
    ),
    groups: [...(state.groups ?? []), { id, elementIds }],
  };
}

export function removeGroup(state: StagePlanState, groupId: string): StagePlanState {
  return {
    ...state,
    elements: state.elements.map((el) =>
      el.parentId === groupId ? { ...el, parentId: null } : el,
    ),
    groups: (state.groups ?? []).filter((g) => g.id !== groupId),
  };
}

/* ------------------------------------------------------------------ */
/* Undo/redo: plain state stack (command pattern at the state level). */
/* ------------------------------------------------------------------ */

export interface StageHistory {
  past: StagePlanState[];
  present: StagePlanState;
  future: StagePlanState[];
}

export function initHistory(present: StagePlanState): StageHistory {
  return { past: [], present, future: [] };
}

export function commitHistory(history: StageHistory, next: StagePlanState): StageHistory {
  if (next === history.present) return history;
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function undoHistory(history: StageHistory): StageHistory {
  const prev = history.past[history.past.length - 1];
  if (!prev) return history;
  return {
    past: history.past.slice(0, -1),
    present: prev,
    future: [history.present, ...history.future].slice(0, HISTORY_LIMIT),
  };
}

export function redoHistory(history: StageHistory): StageHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/** Place a single script character at the stage center (grid-snapped). */
export function addCharacter(
  state: StagePlanState,
  c: ScriptCharacter,
  config?: ElementConfiguration,
): StagePlanState {
  const { width, height } = state.plan.dimensionsMm;
  return addElement(
    state,
    characterElement(
      c,
      snapMmToGrid(Math.round(width / 2), DEFAULT_STAGE_GRID_MM),
      snapMmToGrid(Math.round(height / 2), DEFAULT_STAGE_GRID_MM),
      config,
    ),
  );
}

/* --------------------------------------------------------------------------
 * Openings (#330): doors/windows cut into walls. Separate scene objects
 * (state.openings) rather than wall semantics: placed on a wall, draggable
 * along walls with corner hopping.
 * ------------------------------------------------------------------------ */

/** Default opening widths along the wall (#330). */
export const DEFAULT_OPENING_WIDTH_MM = { door: 900, window: 1200 } as const;

export function openingsOf(state: StagePlanState): StageOpening[] {
  return state.openings ?? [];
}

/** Create an opening object (#330); id is generated here so drafts can use it. */
export function makeOpening(
  kind: StageOpening["kind"],
  wallId: string,
  offsetMm: number,
  widthMm?: number,
): StageOpening {
  return {
    id: `opening-${crypto.randomUUID()}`,
    kind,
    wallId,
    offsetMm: intMm(offsetMm),
    widthMm: widthMm ?? DEFAULT_OPENING_WIDTH_MM[kind],
  };
}

export function addOpening(
  state: StagePlanState,
  kind: StageOpening["kind"],
  wallId: string,
  offsetMm: number,
  widthMm?: number,
): StagePlanState {
  return {
    ...state,
    openings: [...openingsOf(state), makeOpening(kind, wallId, offsetMm, widthMm)],
  };
}

export function updateOpening(
  state: StagePlanState,
  id: string,
  patch: Partial<Omit<StageOpening, "id">>,
): StagePlanState {
  return {
    ...state,
    openings: openingsOf(state).map((o) => {
      if (o.id !== id) return o;
      const next = { ...o, ...patch, id: o.id };
      if (typeof next.offsetMm === "number") next.offsetMm = intMm(next.offsetMm);
      if (typeof next.widthMm === "number") next.widthMm = Math.max(1, intMm(next.widthMm));
      return next;
    }),
  };
}

export function removeOpening(state: StagePlanState, id: string): StagePlanState {
  return { ...state, openings: openingsOf(state).filter((o) => o.id !== id) };
}

/** Anything with wall endpoints: persisted walls and package walls alike. */
export type WallEndpoints = { a: { x: number; y: number }; b: { x: number; y: number } };

export function wallLengthMm(wall: WallEndpoints): number {
  return Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
}

/** Opening span along its host wall center-line, clamped to the wall. */
export function openingSpanMm(
  wall: WallEndpoints,
  opening: StageOpening,
): { startMm: number; endMm: number } {
  const len = wallLengthMm(wall);
  const half = opening.widthMm / 2;
  const center = Math.min(Math.max(opening.offsetMm, half), Math.max(len - half, half));
  return { startMm: center - half, endMm: center + half };
}

/** One drawable piece of a wall center-line in 2D (#330). */
export type WallDrawSegment =
  | { kind: "solid"; a: { x: number; y: number }; b: { x: number; y: number } }
  | {
      kind: "opening";
      a: { x: number; y: number };
      b: { x: number; y: number };
      opening: StageOpening;
    };

/**
 * Split a wall center-line into 2D drawing segments around its openings
 * (#330): solid pieces to stroke as wall, and opening spans (door = leave the
 * gap empty, window = draw a thin center line). `capMm` shortens the solid
 * ends that abut an opening so a square line cap (which extends by half the
 * stroke width) stops exactly at the span boundary.
 */
export function wallDrawSegments(
  wall: WallEndpoints,
  openings: StageOpening[],
  capMm = 0,
): WallDrawSegment[] {
  const len = wallLengthMm(wall);
  if (len < 1e-9) return [];
  const d = { x: (wall.b.x - wall.a.x) / len, y: (wall.b.y - wall.a.y) / len };
  const at = (s: number) => ({ x: wall.a.x + d.x * s, y: wall.a.y + d.y * s });
  const sorted = openings
    .map((o) => ({ o, span: openingSpanMm(wall, o) }))
    .sort((p, q) => p.span.startMm - q.span.startMm);
  const segments: WallDrawSegment[] = [];
  let cursor = 0;
  for (const { o, span } of sorted) {
    const start = Math.max(span.startMm, cursor);
    const end = Math.min(span.endMm, len);
    if (end <= start) continue;
    const solidEnd = start - capMm;
    if (solidEnd > cursor) segments.push({ kind: "solid", a: at(cursor), b: at(solidEnd) });
    segments.push({ kind: "opening", a: at(start), b: at(end), opening: o });
    cursor = end;
  }
  const tailStart = cursor > 0 ? cursor + capMm : 0;
  if (tailStart < len) segments.push({ kind: "solid", a: at(tailStart), b: at(len) });
  return segments;
}

/** Wall reference for snapping: id + endpoints (persisted or package walls). */
export type SnapWall = { id: string } & WallEndpoints;

/**
 * Snap a plan point to the nearest wall (#330): used for opening placement
 * (arm + click) and dragging. Returns the wall id and the offset along its
 * center-line, clamped so a width-wide opening stays fully on the wall.
 * Picking the globally nearest wall is what makes drags hop across connected
 * walls at corners. Returns null when no wall is within maxDistMm.
 */
export function resolveWallSnap(
  walls: SnapWall[],
  point: { x: number; y: number },
  widthMm: number,
  maxDistMm = 400,
  includeWall?: (wall: SnapWall) => boolean,
): { wallId: string; offsetMm: number; distMm: number } | null {
  let best: { wallId: string; offsetMm: number; distMm: number } | null = null;
  for (const wall of walls) {
    if (includeWall && !includeWall(wall)) continue;
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const t = ((point.x - wall.a.x) * dx + (point.y - wall.a.y) * dy) / (len * len);
    const clampedT = Math.min(1, Math.max(0, t));
    const projX = wall.a.x + dx * clampedT;
    const projY = wall.a.y + dy * clampedT;
    const dist = Math.hypot(point.x - projX, point.y - projY);
    if (dist > maxDistMm) continue;
    if (best && dist >= best.distMm) continue;
    const half = widthMm / 2;
    const raw = clampedT * len;
    const offsetMm = Math.min(Math.max(raw, half), Math.max(len - half, half));
    best = { wallId: wall.id, offsetMm: intMm(offsetMm), distMm: dist };
  }
  return best;
}

/**
 * Topmost opening whose span (plus tolerance) contains the plan point (#330):
 * hit-testing for selection and drag start in the editors. `tolMm` is measured
 * perpendicular to the host wall's center-line.
 */
export function openingAtPoint(
  walls: SnapWall[],
  openings: StageOpening[],
  point: { x: number; y: number },
  tolMm: number,
): StageOpening | null {
  for (let i = openings.length - 1; i >= 0; i--) {
    const opening = openings[i];
    const wall = walls.find((w) => w.id === opening.wallId);
    if (!wall) continue;
    const dx = wall.b.x - wall.a.x;
    const dy = wall.b.y - wall.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const t = ((point.x - wall.a.x) * dx + (point.y - wall.a.y) * dy) / (len * len);
    const projX = wall.a.x + dx * t;
    const projY = wall.a.y + dy * t;
    if (Math.hypot(point.x - projX, point.y - projY) > tolMm) continue;
    const along = t * len;
    const { startMm, endMm } = openingSpanMm(wall, opening);
    if (along >= startMm - tolMm && along <= endMm + tolMm) return opening;
  }
  return null;
}
