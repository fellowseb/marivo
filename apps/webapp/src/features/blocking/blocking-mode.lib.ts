/**
 * Blocking page mode state machine (#293). The mode is DERIVED from the
 * underlying state, never stored, so it cannot drift out of sync:
 *
 *   playing                    → "playback"
 *   else a movement cue selected → "movement-cue-selected"
 *   else a stage item selected   → "stage-item-selected"
 *   else                         → "default"
 *
 * A selected lineAudio cue is deliberately not a mode: it only feeds the
 * Cues panel and doesn't lock the 2D view.
 */
export type BlockingMode = "default" | "stage-item-selected" | "movement-cue-selected" | "playback";
// later: | "floorplan-edition"

export interface DeriveModeInput {
  playing: boolean;
  /** kind of the selected cue, if any ("lineAudio" cues don't change the mode) */
  selectedCueKind: "lineAudio" | "movement" | null;
  selectedItemId: string | null;
}

export function deriveBlockingMode(input: DeriveModeInput): BlockingMode {
  if (input.playing) return "playback";
  if (input.selectedCueKind === "movement") return "movement-cue-selected";
  if (input.selectedItemId) return "stage-item-selected";
  return "default";
}

/** stage items can only be moved/rotated in stage-item-selected mode (#293) */
export function itemsMovableIn(mode: BlockingMode): boolean {
  return mode === "stage-item-selected";
}

/** movement cues can only be edited in movement-cue-selected mode (#293) */
export function movementEditableIn(mode: BlockingMode): boolean {
  return mode === "movement-cue-selected";
}

/** in playback mode neither stage items nor cues can be selected (#293) */
export function selectionAllowedIn(mode: BlockingMode): boolean {
  return mode !== "playback";
}
