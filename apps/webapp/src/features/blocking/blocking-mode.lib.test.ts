import { describe, it, expect } from "vitest";
import {
  deriveBlockingMode,
  itemsMovableIn,
  movementEditableIn,
  selectionAllowedIn,
} from "./blocking-mode.lib";

describe("deriveBlockingMode (#293)", () => {
  it("playback wins over everything", () => {
    expect(
      deriveBlockingMode({ playing: true, selectedCueKind: "movement", selectedItemId: "el-1" }),
    ).toBe("playback");
    expect(deriveBlockingMode({ playing: true, selectedCueKind: null, selectedItemId: null })).toBe(
      "playback",
    );
  });

  it("a selected movement cue gives movement-cue-selected, even with an item selected", () => {
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: "movement", selectedItemId: "el-1" }),
    ).toBe("movement-cue-selected");
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: "movement", selectedItemId: null }),
    ).toBe("movement-cue-selected");
  });

  it("a selected lineAudio cue is NOT a mode", () => {
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: "lineAudio", selectedItemId: null }),
    ).toBe("default");
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: "lineAudio", selectedItemId: "el-1" }),
    ).toBe("stage-item-selected");
  });

  it("stage item selected → stage-item-selected; nothing → default", () => {
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: null, selectedItemId: "el-1" }),
    ).toBe("stage-item-selected");
    expect(
      deriveBlockingMode({ playing: false, selectedCueKind: null, selectedItemId: null }),
    ).toBe("default");
  });
});

describe("mode guards (#293)", () => {
  it("items are movable only in stage-item-selected", () => {
    expect(itemsMovableIn("stage-item-selected")).toBe(true);
    expect(itemsMovableIn("default")).toBe(false);
    expect(itemsMovableIn("movement-cue-selected")).toBe(false);
    expect(itemsMovableIn("playback")).toBe(false);
  });

  it("movements are editable only in movement-cue-selected", () => {
    expect(movementEditableIn("movement-cue-selected")).toBe(true);
    expect(movementEditableIn("stage-item-selected")).toBe(false);
    expect(movementEditableIn("playback")).toBe(false);
    expect(movementEditableIn("default")).toBe(false);
  });

  it("selection is not allowed in playback", () => {
    expect(selectionAllowedIn("playback")).toBe(false);
    expect(selectionAllowedIn("default")).toBe(true);
    expect(selectionAllowedIn("stage-item-selected")).toBe(true);
    expect(selectionAllowedIn("movement-cue-selected")).toBe(true);
  });
});
