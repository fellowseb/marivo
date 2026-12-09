import { describe, it, expect } from "vitest";
import {
  addMovementCue,
  buildLineTracks,
  buildMovementTracks,
  computeTimings,
  CUE_HANDLE_PX,
  cueEdgeAt,
  cuesAtTime,
  cuesInWindow,
  currentLineAudioCue,
  easeInOut,
  estimateLineDurationMs,
  formatMsAsSeconds,
  generateKeyframes,
  gridMsForZoom,
  lastMovementEndedAtMs,
  lerpAngleDeg,
  lerpPose,
  movementCoveringAtMs,
  lineCueStarts,
  lineReadProgress,
  lineStartMsByLineId,
  nextLineStartMs,
  previousLineStartMs,
  msAtCanvasX,
  moveCueEndpoint,
  paintCueKindIcon,
  MOVEMENT_FACE_ALIGN_MS,
  trajectoryHeadingDeg,
  movementPoseAtTime,
  movementTrackId,
  resizeCueLeft,
  resizeCueRight,
  setCueRange,
  snapMs,
  timestampForLine,
  timelineDurationMs,
  visibleWindowMs,
  wordBoundaryMs,
  clampLineRangeToTrack,
} from "./blocking-timeline.lib";
import { LINE_GAP_MS } from "./blocking.config";
import type { Pose, Track } from "./blocking.models";

function movementTrack(id: string, cues: Track["cues"] = []): Track {
  return {
    id: movementTrackId(id),
    kind: "movement",
    subjectId: id,
    label: id,
    color: "#3b82f6",
    cues,
  };
}

function cue(id: string, trackId: string, startMs: number, durationMs: number) {
  return { id, trackId, startMs, durationMs, kind: "movement" as const, editable: true };
}

describe("blocking-timeline lib", () => {
  it("estimateLineDurationMs uses WPM", () => {
    expect(estimateLineDurationMs("", 140)).toBe(0);
    // 14 words at 140 wpm = 6s = 6000ms
    expect(
      estimateLineDurationMs(
        "one two three four five six seven eight nine ten eleven twelve thirteen fourteen",
        140,
      ),
    ).toBe(6000);
  });

  it("buildLineTracks creates one lineAudio track per speaking character (#249)", () => {
    const lines = [
      { id: "l1", type: "heading", text: "ACTE I" },
      { id: "l2", type: "chartext", text: "Bonjour monsieur", characters: ["c1"] },
      { id: "l3", type: "freetext", text: "une didascalie" },
      { id: "l4", type: "chartext", text: "oui", characters: ["c2"] },
      { id: "l5", type: "chartext", text: "oui encore", characters: ["c1"] },
    ];
    const characters = [
      { id: "c1", label: "DORANTE" },
      { id: "c2", label: "CLÉON" },
    ];
    const tracks = buildLineTracks(lines, characters);
    expect(tracks.map((t) => [t.subjectId, t.label])).toEqual([
      ["c1", "DORANTE"],
      ["c2", "CLÉON"],
    ]);
    const c1 = tracks.find((t) => t.subjectId === "c1")!;
    expect(c1.cues).toHaveLength(2);
    expect(c1.cues.every((c) => c.editable && c.kind === "lineAudio")).toBe(true); // always editable; first edit flips to manual (#211)
    // sequential timings across the whole script: l5 starts after l2+l4
    expect(c1.cues[1].startMs).toBeGreaterThan(c1.cues[0].startMs);
    expect(c1.cues[0].data).toMatchObject({ lineId: "l2" });
  });

  it("buildMovementTracks shows only elements with cues — empty tracks are hidden by default (#249)", () => {
    const persisted: Track[] = [
      { ...movementTrack("el-1"), cues: [cue("cue-1", movementTrackId("el-1"), 0, 2000)] },
    ];
    const tracks = buildMovementTracks(
      [
        { id: "el-1", label: "DORANTE" },
        { id: "el-2", label: "Table" },
      ],
      persisted,
    );
    expect(tracks.map((t) => t.subjectId)).toEqual(["el-1"]);
    expect(tracks[0].cues.map((c) => c.id)).toEqual(["cue-1"]);
  });

  it("timelineDurationMs is the end of the last cue", () => {
    const tracks = buildLineTracks(
      [{ id: "l1", type: "chartext", text: "a b c d e f g", characters: ["c1"] }],
      [{ id: "c1", label: "DORANTE" }],
    );
    const total = timelineDurationMs(tracks);
    expect(total).toBe(estimateLineDurationMs("a b c d e f g"));
  });

  it("snapMs snaps to the grid unless bypassed", () => {
    expect(snapMs(1234, 500, false)).toBe(1000);
    expect(snapMs(1300, 500, false)).toBe(1500);
    expect(snapMs(1234, 500, true)).toBe(1234);
  });
});

describe("cue math (#249)", () => {
  const pose = { xMm: 1000, yMm: 2000, rotationDeg: 0 };

  it("addMovementCue lasts until the next cue or 10s, defaulting to a 2m translation", () => {
    const track = movementTrack("el-1", [cue("c1", movementTrackId("el-1"), 8000, 1000)]);
    const { track: next, cue: added } = addMovementCue(track, 1000, pose);
    // next cue starts at 8000 => duration 7000 (not the 10s cap)
    expect(added.startMs).toBe(1000);
    expect(added.durationMs).toBe(7000);
    expect(added.data).toMatchObject({
      elementId: "el-1",
      from: pose,
      to: { xMm: 3000, yMm: 2000, rotationDeg: 0 },
    });
    // without a following cue, the 10s cap applies
    const { cue: capped } = addMovementCue(movementTrack("el-1"), 1000, pose);
    expect(capped.durationMs).toBe(10_000);
    expect(next.cues).toHaveLength(2);
  });

  it("addMovementCue with faceTrajectory defaults the end rotation to face the move (arrow forward is +y at rotation 0)", () => {
    const from = { xMm: 1000, yMm: 2000, rotationDeg: 90 };
    // default move is +2000mm in x => heading 0deg => facing rotation 0 - 90
    const { cue } = addMovementCue(movementTrack("el-1"), 1000, from, { faceTrajectory: true });
    expect(cue.data).toMatchObject({ to: { xMm: 3000, yMm: 2000, rotationDeg: -90 } });
    // a negative dx faces backwards: heading 180 => facing 90
    const back = addMovementCue(movementTrack("el-1"), 1000, from, {
      dxMm: -2000,
      faceTrajectory: true,
    });
    expect((back.cue.data as { to: Pose }).to.rotationDeg).toBeCloseTo(90);
    // without faceTrajectory (props) the end rotation is copied from "from"
    const prop = addMovementCue(movementTrack("el-1"), 1000, from);
    expect((prop.cue.data as { to: Pose }).to.rotationDeg).toBe(90);
  });

  it("addMovementCue rounds fractional timestamps to integers (API safeint schema)", () => {
    // the playhead can be fractional (seek click, playback clock)
    const { cue } = addMovementCue(movementTrack("el-1"), 1000.7, pose);
    expect(Number.isInteger(cue.startMs)).toBe(true);
    expect(Number.isInteger(cue.durationMs)).toBe(true);
    expect(cue.startMs).toBe(1001);
    // fractional untilMs is rounded too
    const withLine = addMovementCue(movementTrack("el-1"), 1000, pose, { untilMs: 6000.4 });
    expect(Number.isInteger(withLine.cue.durationMs)).toBe(true);
    expect(withLine.cue.durationMs).toBe(5000);
  });

  it("addMovementCue chains the FOLLOWING cue's from to the new cue's to (#249)", () => {
    const tid = movementTrackId("el-1");
    const existing = {
      id: "c1",
      trackId: tid,
      startMs: 8000,
      durationMs: 1000,
      kind: "movement" as const,
      editable: true,
      data: {
        elementId: "el-1",
        from: { xMm: 5000, yMm: 0, rotationDeg: 0 },
        to: { xMm: 6000, yMm: 0, rotationDeg: 0 },
      } as unknown as Record<string, unknown>,
    };
    const { track: next, cue } = addMovementCue(movementTrack("el-1", [existing]), 1000, pose);
    const c1 = next.cues.find((c) => c.id === "c1")!;
    // the cue after the new one now starts where the new one ends
    expect((c1.data as unknown as { from: Pose }).from).toEqual(
      (cue.data as unknown as { to: Pose }).to,
    );
  });

  it("addMovementCue ends at the audio-line end (untilMs) when given, still capped by the next movement", () => {
    const tid = movementTrackId("el-1");
    // line end at 6000, next movement at 8000 => cue ends at 6000
    const withLine = addMovementCue(
      movementTrack("el-1", [cue("c1", tid, 8000, 1000)]),
      1000,
      pose,
      {
        untilMs: 6000,
      },
    );
    expect(withLine.cue.durationMs).toBe(5000);
    // line end beyond the next movement => the next movement wins
    const capped = addMovementCue(movementTrack("el-1", [cue("c1", tid, 3000, 1000)]), 1000, pose, {
      untilMs: 9000,
    });
    expect(capped.cue.durationMs).toBe(2000);
    // line end in the past => minimum duration
    const past = addMovementCue(movementTrack("el-1"), 1000, pose, { untilMs: 500 });
    expect(past.cue.durationMs).toBe(500);
  });

  it("lerpPose interpolates linearly and takes the shortest rotation arc", () => {
    expect(
      lerpPose({ xMm: 0, yMm: 0, rotationDeg: 0 }, { xMm: 2000, yMm: 1000, rotationDeg: 90 }, 0.5),
    ).toEqual({
      xMm: 1000,
      yMm: 500,
      rotationDeg: 45,
    });
    // 350 -> 10 goes through 0 (shortest arc: +20), not -340: 350 + 20*0.5 = 360
    expect(
      lerpPose({ xMm: 0, yMm: 0, rotationDeg: 350 }, { xMm: 0, yMm: 0, rotationDeg: 10 }, 0.5)
        .rotationDeg,
    ).toBe(360);
  });

  it("resizeCueRight pushes overlapping cues to the right, cascading", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [
      cue("a", tid, 0, 2000),
      cue("b", tid, 3000, 1000),
      cue("c", tid, 4500, 1000),
      cue("d", tid, 10_000, 1000),
    ]);
    // extend a to end at 4000 (snapped): b (3000-4000) and c (4500..) shift right
    const next = resizeCueRight(track, "a", 4000, 500, false);
    const byId = Object.fromEntries(next.cues.map((c) => [c.id, c]));
    expect(byId.a.durationMs).toBe(4000);
    expect(byId.b.startMs).toBe(4000); // pushed by the overlap
    expect(byId.c.startMs).toBe(5000); // pushed after b (4000+1000)
    expect(byId.d.startMs).toBe(10_000); // untouched
  });

  it("resizeCueRight snaps to the grid and enforces a minimum duration", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [cue("a", tid, 1000, 2000)]);
    const snapped = resizeCueRight(track, "a", 2600, 500, false);
    expect(snapped.cues[0].durationMs).toBe(1500); // 2600 snaps to 2500: 1000 -> 2500
    const min = resizeCueRight(track, "a", 1100, 500, false);
    expect(min.cues[0].durationMs).toBe(500); // MIN_CUE_MS
  });

  it("resizeCueRight does not touch read-only (lineAudio) cues", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [{ ...cue("a", tid, 0, 2000), editable: false }]);
    expect(resizeCueRight(track, "a", 9000, 500, false)).toBe(track);
  });

  it("resizeCueRight/Left return the SAME track reference on a no-op (handle click without drag, or snapped back to the same grid cell)", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [cue("a", tid, 1000, 2000), cue("b", tid, 5000, 1000)]);
    // identical target
    expect(resizeCueRight(track, "a", 3000, 500, false)).toBe(track);
    expect(resizeCueLeft(track, "a", 1000, 500, false)).toBe(track);
    // off-grid targets that snap back to the current edge
    expect(resizeCueRight(track, "a", 3100, 500, false)).toBe(track); // snaps to 3000
    expect(resizeCueLeft(track, "a", 1100, 500, false)).toBe(track); // snaps to 1000
    // a real change still returns a new track
    expect(resizeCueRight(track, "a", 3600, 500, false)).not.toBe(track);
    expect(resizeCueLeft(track, "a", 1400, 500, false)).not.toBe(track);
  });

  it("resizeCueLeft clamps after the previous cue's end (no overlap)", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [cue("a", tid, 0, 2000), cue("b", tid, 5000, 2000)]);
    const next = resizeCueLeft(track, "b", 500, 500, false);
    const b = next.cues.find((c) => c.id === "b")!;
    expect(b.startMs).toBe(2000); // clamped to a's end
    expect(b.durationMs).toBe(5000); // duration preserved (5000 -> 7000... start+dur = 7000)
    // cannot shrink below MIN_CUE_MS
    const tiny = resizeCueLeft(track, "b", 6900, 500, true);
    expect(tiny.cues.find((c) => c.id === "b")!.durationMs).toBe(500);
  });

  it("setCueRange applies from/to edits from the inspector", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [cue("a", tid, 1000, 2000)]);
    const moved = setCueRange(track, "a", { startMs: 3000 });
    expect(moved.cues[0]).toMatchObject({ startMs: 3000, durationMs: 2000 });
    const resized = setCueRange(track, "a", { endMs: 8000 });
    expect(resized.cues[0]).toMatchObject({ startMs: 1000, durationMs: 7000 });
  });

  it("cuesAtTime returns the cues active at a timestamp, optionally per subject", () => {
    const t1 = movementTrack("el-1", [cue("a", movementTrackId("el-1"), 0, 2000)]);
    const t2 = movementTrack("el-2", [cue("b", movementTrackId("el-2"), 1000, 2000)]);
    expect(cuesAtTime([t1, t2], 1500).map((c) => c.id)).toEqual(["a", "b"]);
    expect(cuesAtTime([t1, t2], 1500, "el-2").map((c) => c.id)).toEqual(["b"]);
    expect(cuesAtTime([t1, t2], 5000)).toEqual([]);
  });
});

describe("windowed rendering", () => {
  it("visibleWindowMs converts scroll position to a ms window with preload margin", () => {
    // 0.05 px/ms => 1000px = 20000ms; clientWidth 500px = 10000ms; preload 5000
    const w = visibleWindowMs(1000, 500, 60000, 5000);
    expect(w.startMs).toBe(15000);
    expect(w.endMs).toBe(35000);
    // clamped at the end
    const w2 = visibleWindowMs(3000, 500, 60000, 5000);
    expect(w2.endMs).toBe(60000);
  });

  it("cuesInWindow keeps only intersecting cues", () => {
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [
      cue("c1", tid, 0, 1000),
      cue("c2", tid, 5000, 1000),
      cue("c3", tid, 9500, 1000),
    ]);
    const inWindow = cuesInWindow(track, 4000, 10000).map((c) => c.id);
    expect(inWindow).toEqual(["c2", "c3"]); // c3 overlaps the end edge
  });
});

describe("keyframe generation & timing (#209)", () => {
  it("generateKeyframes: one keyframe per chartext line start, non-spoken lines skipped", () => {
    const kfs = generateKeyframes([
      { id: "l1", type: "heading", text: "ACTE I" },
      { id: "l2", type: "chartext", text: "Bonjour monsieur" },
      { id: "l3", type: "freetext", text: "didascalie" },
      { id: "l4", type: "chartext", text: "oui" },
    ]);
    expect(kfs.map((k) => [k.lineId, k.kind, k.wordOffset])).toEqual([
      ["l2", "lineStart", 0],
      ["l4", "lineStart", 0],
    ]);
    expect(kfs.every((k) => k.startMs === 0 && k.durationMs === 0)).toBe(true);
  });

  it("generateKeyframes: empty script yields no keyframes", () => {
    expect(generateKeyframes([])).toEqual([]);
  });

  it("generateKeyframes: long lines (>15 words) split into intra-line keyframes on punctuation", () => {
    // 20 words with punctuation after words 5, 10, 15
    const text =
      "un deux trois quatre cinq, six sept huit neuf dix; onze douze treize quatorze quinze. seize dix-sept dix-huit dix-neuf vingt";
    const kfs = generateKeyframes([{ id: "l1", type: "chartext", text }]);
    expect(kfs).toHaveLength(4);
    expect(kfs.map((k) => k.kind)).toEqual(["lineStart", "intraLine", "intraLine", "intraLine"]);
    // word offsets are cumulative: 0, 5, 10, 15
    expect(kfs.map((k) => k.wordOffset)).toEqual([0, 5, 10, 15]);
    // segment word counts sum to the total 20
    expect(kfs.reduce((sum, k) => sum + k.segmentWords, 0)).toBe(20);
  });

  it("generateKeyframes: long line without punctuation stays a single keyframe", () => {
    const text = Array.from({ length: 20 }, (_, i) => `w${i}`).join(" ");
    const kfs = generateKeyframes([{ id: "l1", type: "chartext", text }]);
    expect(kfs).toHaveLength(1);
    expect(kfs[0].segmentWords).toBe(20);
  });

  it("computeTimings: WPM math lays segments out sequentially with a 500ms inter-line gap (#269)", () => {
    const kfs = generateKeyframes([
      { id: "l1", type: "chartext", text: "one two three four five six seven" }, // 7 words
      { id: "l2", type: "chartext", text: "eight nine ten" }, // 3 words
    ]);
    const tl = computeTimings(kfs, { wpm: 140 });
    // 7 words @140wpm = 3000ms, 3 words = 1286ms (rounded); LINE_GAP_MS=500 between lines
    expect(tl.keyframes[0]).toMatchObject({ startMs: 0, durationMs: 3000 });
    expect(tl.keyframes[1]).toMatchObject({
      startMs: 3000 + LINE_GAP_MS,
      durationMs: Math.round((3 / 140) * 60000),
    });
    expect(tl.totalDurationMs).toBe(3000 + LINE_GAP_MS + Math.round((3 / 140) * 60000));
  });

  it("computeTimings: gapMs is configurable and 0 restores back-to-back layout (#269)", () => {
    const kfs = generateKeyframes([
      { id: "l1", type: "chartext", text: "one two three four five six seven" },
      { id: "l2", type: "chartext", text: "eight nine ten" },
    ]);
    const noGap = computeTimings(kfs, { wpm: 140, gapMs: 0 });
    expect(noGap.keyframes[1].startMs).toBe(3000);
    const custom = computeTimings(kfs, { wpm: 140, gapMs: 2000 });
    expect(custom.keyframes[1].startMs).toBe(5000);
  });

  it("computeTimings: the gap applies between lines, not between a line's intra-line segments (#269)", () => {
    const text =
      "un deux trois quatre cinq, six sept huit neuf dix; onze douze treize quatorze quinze. seize dix-sept dix-huit dix-neuf vingt";
    const kfs = generateKeyframes([{ id: "l1", type: "chartext", text }]); // 4 segments
    const tl = computeTimings(kfs, { wpm: 140, gapMs: 500 });
    // segments of the SAME line are back-to-back; only a following lineStart gets the gap
    expect(tl.keyframes[1].startMs).toBe(tl.keyframes[0].durationMs);
    expect(tl.keyframes[2].startMs).toBe(tl.keyframes[0].durationMs + tl.keyframes[1].durationMs);
    expect(tl.keyframes[3].startMs).toBe(
      tl.keyframes[0].durationMs + tl.keyframes[1].durationMs + tl.keyframes[2].durationMs,
    );
  });

  it("lineReadProgress: progress within the cue, null outside (#269)", () => {
    const cue = { startMs: 1000, durationMs: 2000 };
    expect(lineReadProgress(500, cue)).toBeNull();
    expect(lineReadProgress(1000, cue)).toBe(0);
    expect(lineReadProgress(2000, cue)).toBe(0.5);
    expect(lineReadProgress(2999, cue)).toBeCloseTo(0.9995);
    expect(lineReadProgress(3000, cue)).toBeNull();
    expect(lineReadProgress(1500, null)).toBeNull();
    expect(lineReadProgress(1500, { startMs: 0, durationMs: 0 })).toBeNull();
  });

  it("lineCueStarts / previousLineStartMs / nextLineStartMs (#269)", () => {
    const tracks = [
      {
        kind: "lineAudio" as const,
        cues: [
          { id: "c1", startMs: 0, durationMs: 1000 },
          { id: "c2", startMs: 1500, durationMs: 1000 },
        ],
      },
      {
        kind: "lineAudio" as const,
        cues: [{ id: "c3", startMs: 3000, durationMs: 500 }],
      },
      { kind: "movement" as const, cues: [{ id: "m1", startMs: 500, durationMs: 100 }] },
    ];
    const starts = lineCueStarts(tracks);
    expect(starts).toEqual([0, 1500, 3000]); // sorted, de-duplicated, movement excluded
    // previous: mid-line -> current line's start
    expect(previousLineStartMs(starts, 1000)).toBe(0);
    expect(previousLineStartMs(starts, 2000)).toBe(1500);
    // previous: exactly at a line start -> the one before
    expect(previousLineStartMs(starts, 1500)).toBe(0);
    expect(previousLineStartMs(starts, 0)).toBe(0); // first line: stays
    // next: first start strictly after the playhead
    expect(nextLineStartMs(starts, 0)).toBe(1500);
    expect(nextLineStartMs(starts, 1000)).toBe(1500);
    expect(nextLineStartMs(starts, 3000)).toBeUndefined();
    expect(previousLineStartMs([], 100)).toBeUndefined();
    expect(nextLineStartMs([], 100)).toBeUndefined();
  });

  it("currentLineAudioCue: containing cue, carry-over during the gap, null before the first (#269)", () => {
    const tracks = [
      {
        kind: "lineAudio" as const,
        cues: [
          { id: "c1", startMs: 0, durationMs: 1000 },
          { id: "c2", startMs: 1500, durationMs: 1000 }, // 500ms gap after c1
        ],
      },
      { kind: "movement" as const, cues: [{ id: "m1", startMs: 0, durationMs: 9999 }] },
    ];
    expect(currentLineAudioCue(tracks, -1)).toBeNull();
    expect(currentLineAudioCue(tracks, 0)).toEqual({ cue: tracks[0].cues[0], progress: 0 });
    expect(currentLineAudioCue(tracks, 500)).toEqual({ cue: tracks[0].cues[0], progress: 0.5 });
    // in the inter-line gap, the last ended cue carries over with progress 1
    expect(currentLineAudioCue(tracks, 1200)).toEqual({ cue: tracks[0].cues[0], progress: 1 });
    expect(currentLineAudioCue(tracks, 1500)).toEqual({ cue: tracks[0].cues[1], progress: 0 });
    expect(currentLineAudioCue(tracks, 2000)).toEqual({ cue: tracks[0].cues[1], progress: 0.5 });
    expect(currentLineAudioCue(tracks, 2500)).toEqual({ cue: tracks[0].cues[1], progress: 1 });
    // movement cues are ignored
    expect(currentLineAudioCue(tracks, 500)?.cue.id).toBe("c1");
  });

  it("computeTimings: manual overrides pin duration and shift subsequent keyframes", () => {
    const kfs = generateKeyframes([
      { id: "l1", type: "chartext", text: "one two three four" },
      { id: "l2", type: "chartext", text: "five six" },
    ]);
    const tl = computeTimings(kfs, {
      wpm: 140,
      overrides: { "kf-l1-0": { durationMs: 10_000 } },
    });
    expect(tl.keyframes[0].durationMs).toBe(10_000);
    expect(tl.keyframes[1].startMs).toBe(10_000 + LINE_GAP_MS);
    // an explicit startMs override pins the keyframe
    const tl2 = computeTimings(kfs, {
      wpm: 140,
      overrides: { "kf-l2-0": { startMs: 60_000 } },
    });
    expect(tl2.keyframes[1].startMs).toBe(60_000);
    expect(tl2.totalDurationMs).toBe(60_000 + tl2.keyframes[1].durationMs);
  });

  it("computeTimings: empty input gives an empty timeline", () => {
    expect(computeTimings([])).toEqual({ keyframes: [], totalDurationMs: 0 });
  });

  it("buildLineTracks times lineAudio cues via the keyframe timeline", () => {
    const tracks = buildLineTracks(
      [
        {
          id: "l1",
          type: "chartext",
          text: "one two three four five six seven",
          characters: ["c1"],
        }, // 3000ms
        { id: "l2", type: "chartext", text: "eight nine ten", characters: ["c1"] },
      ],
      [{ id: "c1", label: "DORANTE" }],
    );
    const audio = tracks.find((t) => t.kind === "lineAudio")!;
    expect(audio.cues[0]).toMatchObject({ startMs: 0, durationMs: 3000, editable: true });
    expect(audio.cues[1].startMs).toBe(3000 + LINE_GAP_MS);
  });
});

describe("moveCueEndpoint (#249)", () => {
  const mc = (
    id: string,
    tid: string,
    startMs: number,
    durationMs: number,
    from: Pose,
    to: Pose,
  ) => ({
    id,
    trackId: tid,
    startMs,
    durationMs,
    kind: "movement" as const,
    editable: true,
    data: { elementId: "el-1", from, to } as unknown as Record<string, unknown>,
  });
  const poseOf = (c: Track["cues"][number]) => c.data as unknown as { from: Pose; to: Pose };

  it("chains endpoints: editing a cue's 'to' updates the NEXT cue's 'from', and editing 'from' updates the PREVIOUS cue's 'to'", () => {
    const p = (xMm: number, yMm: number, rotationDeg = 0): Pose => ({ xMm, yMm, rotationDeg });
    const tid = movementTrackId("el-1");
    const track = movementTrack("el-1", [
      mc("a", tid, 0, 2000, p(0, 0, 0), p(1000, 0, 0)),
      mc("b", tid, 5000, 2000, p(1000, 0, 0), p(3000, 0, 0)),
    ]);
    // a.to -> b.from
    const n1 = moveCueEndpoint(track, "a", "to", p(2000, 500, 90));
    expect(poseOf(n1.cues.find((c) => c.id === "a")!).to).toEqual(p(2000, 500, 90));
    expect(poseOf(n1.cues.find((c) => c.id === "b")!).from).toEqual(p(2000, 500, 90));
    // b.from -> a.to
    const n2 = moveCueEndpoint(track, "b", "from", p(1500, 0, 0));
    expect(poseOf(n2.cues.find((c) => c.id === "b")!).from).toEqual(p(1500, 0, 0));
    expect(poseOf(n2.cues.find((c) => c.id === "a")!).to).toEqual(p(1500, 0, 0));
    // no neighbor on the outer sides: only the edited cue changes
    const n3 = moveCueEndpoint(track, "a", "from", p(50, 0, 0));
    expect(poseOf(n3.cues.find((c) => c.id === "a")!).from).toEqual(p(50, 0, 0));
    expect(poseOf(n3.cues.find((c) => c.id === "b")!).from).toEqual(p(1000, 0, 0));
    const n4 = moveCueEndpoint(track, "b", "to", p(9000, 0, 0));
    expect(poseOf(n4.cues.find((c) => c.id === "b")!).to).toEqual(p(9000, 0, 0));
    expect(poseOf(n4.cues.find((c) => c.id === "a")!).to).toEqual(p(1000, 0, 0));
  });

  it("updates the from/to pose of a movement cue", () => {
    const tid = movementTrackId("el-1");
    const data = {
      elementId: "el-1",
      from: { xMm: 0, yMm: 0, rotationDeg: 0 },
      to: { xMm: 2000, yMm: 0, rotationDeg: 0 },
    };
    const track: Track = {
      ...movementTrack("el-1"),
      cues: [
        {
          id: "cue-1",
          trackId: tid,
          startMs: 0,
          durationMs: 2000,
          kind: "movement",
          data: data as unknown as Record<string, unknown>,
          editable: true,
        },
      ],
    };
    const moved = moveCueEndpoint(track, "cue-1", "to", { xMm: 5000, yMm: 1000, rotationDeg: 90 });
    const cueData = moved.cues[0].data as unknown as typeof data;
    expect(cueData.to).toEqual({ xMm: 5000, yMm: 1000, rotationDeg: 90 });
    expect(cueData.from).toEqual(data.from); // from untouched
    // range unchanged
    expect(moved.cues[0].startMs).toBe(0);
    expect(moved.cues[0].durationMs).toBe(2000);
  });
});

describe("formatMsAsSeconds (#249)", () => {
  it("formats ms as seconds with centisecond precision", () => {
    expect(formatMsAsSeconds(0)).toBe("0.00");
    expect(formatMsAsSeconds(12345)).toBe("12.35"); // 1/100s precision
    expect(formatMsAsSeconds(100)).toBe("0.10");
    expect(formatMsAsSeconds(2000)).toBe("2.00");
  });
});

describe("gridMsForZoom (#249)", () => {
  it("keeps grid marks ~25px+ apart at every zoom level", () => {
    expect(gridMsForZoom(0.05)).toBe(500); // default zoom: unchanged 500ms grid
    expect(gridMsForZoom(0.005)).toBe(5000);
    expect(gridMsForZoom(0.2)).toBe(250);
    expect(gridMsForZoom(1)).toBe(25);
    // zoomed all the way in: 10ms = 1/100th of a second precision
    expect(gridMsForZoom(4)).toBe(10);
    expect(gridMsForZoom(100)).toBe(10); // clamped to the finest step
  });
});

describe("msAtCanvasX — cursor mapping (#249)", () => {
  it("maps canvas x over the time area only (after the gutter) and inverts the paint toX", () => {
    // canvas 1000px wide, 110px gutter, window 0..20000ms
    expect(msAtCanvasX(110, 1000, 110, 0, 20000)).toBe(0); // gutter edge = start
    expect(msAtCanvasX(1000, 1000, 110, 0, 20000)).toBe(20000); // right edge = end
    expect(msAtCanvasX(555, 1000, 110, 0, 20000)).toBe(10000); // time-area midpoint
    // inverse of the paint mapping toX = gutter + (ms - start) * (w - gutter) / (end - start)
    const toX = (ms: number) => 110 + (ms / 20000) * 890;
    expect(msAtCanvasX(toX(7300), 1000, 110, 0, 20000)).toBeCloseTo(7300);
    // dividing by the full width instead would drift: right edge would map
    // to 0.89 * window instead of the window end
    expect(msAtCanvasX(1000, 1000, 110, 0, 20000)).not.toBeCloseTo(0.89 * 20000);
  });
});

describe("cueEdgeAt — resize handles (#249)", () => {
  // cue spans [100, 200] px; handles are CUE_HANDLE_PX around each end,
  // including the half sticking out of the cue
  it("detects the left handle zone around the cue start", () => {
    expect(cueEdgeAt(100, 100, 200, true)).toBe("left"); // exactly on the edge
    expect(cueEdgeAt(100 - CUE_HANDLE_PX / 2, 100, 200, true)).toBe("left"); // outer half
    expect(cueEdgeAt(100 + CUE_HANDLE_PX, 100, 200, true)).toBe("left"); // inner limit
    expect(cueEdgeAt(100 + CUE_HANDLE_PX + 1, 100, 200, true)).toBeNull();
    expect(cueEdgeAt(100 - CUE_HANDLE_PX / 2 - 1, 100, 200, true)).toBeNull();
  });

  it("detects the right handle zone around the cue end", () => {
    expect(cueEdgeAt(200, 100, 200, true)).toBe("right");
    expect(cueEdgeAt(200 + CUE_HANDLE_PX / 2, 100, 200, true)).toBe("right");
    expect(cueEdgeAt(200 - CUE_HANDLE_PX, 100, 200, true)).toBe("right");
    expect(cueEdgeAt(200 - CUE_HANDLE_PX - 1, 100, 200, true)).toBeNull();
    expect(cueEdgeAt(200 + CUE_HANDLE_PX / 2 + 1, 100, 200, true)).toBeNull();
  });

  it("returns null in the cue body and for read-only cues", () => {
    expect(cueEdgeAt(150, 100, 200, true)).toBeNull();
    expect(cueEdgeAt(100, 100, 200, false)).toBeNull();
    expect(cueEdgeAt(200, 100, 200, false)).toBeNull();
  });

  it("on a very narrow cue the left handle wins where the zones overlap", () => {
    expect(cueEdgeAt(10, 10, 14, true)).toBe("left");
  });
});

describe("trajectoryHeadingDeg / lerpAngleDeg (#249)", () => {
  it("computes the heading in degrees, 0 = +x axis", () => {
    const o: Pose = { xMm: 0, yMm: 0, rotationDeg: 0 };
    const at = (xMm: number, yMm: number): Pose => ({ xMm, yMm, rotationDeg: 0 });
    expect(trajectoryHeadingDeg(o, at(2000, 0))).toBeCloseTo(0);
    expect(trajectoryHeadingDeg(o, at(0, 2000))).toBeCloseTo(90);
    expect(trajectoryHeadingDeg(o, at(-2000, 0))).toBeCloseTo(180);
    expect(trajectoryHeadingDeg(o, at(0, -2000))).toBeCloseTo(-90);
    expect(trajectoryHeadingDeg(o, at(2000, 2000))).toBeCloseTo(45);
    // zero-length move: no heading
    expect(trajectoryHeadingDeg(at(500, 500), at(500, 500))).toBeNull();
  });

  it("lerpAngleDeg takes the shortest arc", () => {
    expect(lerpAngleDeg(0, 90, 0.5)).toBe(45);
    expect(lerpAngleDeg(350, 10, 0.5)).toBe(360); // via 0, not -340
    expect(lerpAngleDeg(90, 0, 0.5)).toBe(45);
  });

  it("MOVEMENT_FACE_ALIGN_MS is 200ms", () => {
    expect(MOVEMENT_FACE_ALIGN_MS).toBe(200);
  });
});

describe("easeInOut (#249)", () => {
  it("is exact at the endpoints and at the midpoint, and eases elsewhere", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBe(0.5);
    // cubic ease-in-out: at 25% of the cue only 6.25% of the move is done
    expect(easeInOut(0.25)).toBeCloseTo(0.0625);
    // symmetric: 75% of the time => 93.75% of the move
    expect(easeInOut(0.75)).toBeCloseTo(0.9375);
    // clamps out-of-range input
    expect(easeInOut(-1)).toBe(0);
    expect(easeInOut(2)).toBe(1);
  });
});

describe("movementPoseAtTime (#249)", () => {
  const p = (xMm: number, yMm: number, rotationDeg = 0): Pose => ({ xMm, yMm, rotationDeg });

  function movementCue(
    id: string,
    subjectId: string,
    startMs: number,
    durationMs: number,
    from: Pose,
    to: Pose,
  ) {
    return {
      id,
      trackId: movementTrackId(subjectId),
      startMs,
      durationMs,
      kind: "movement" as const,
      editable: true,
      data: { elementId: subjectId, from, to } as unknown as Record<string, unknown>,
    };
  }

  it("interpolates while the playhead is inside a cue, facing the trajectory (arrow forward is +y at rotation 0)", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 1000, 2000, p(0, 0, 0), p(2000, 1000, 90)),
    ]);
    const F = { faceTrajectory: true };
    expect(movementPoseAtTime([track], "el-1", 1000, F)).toEqual(p(0, 0, 0));
    const mid = movementPoseAtTime([track], "el-1", 2000, F)!;
    expect(mid.xMm).toBeCloseTo(1000);
    expect(mid.yMm).toBeCloseTo(500);
    // heading atan2(1000, 2000) = 26.565deg; the marker arrow points +y at
    // rotation 0, so the facing rotation is heading - 90 = -63.435deg — NOT
    // the cue's stored end rotation (90)
    expect(mid.rotationDeg).toBeCloseTo(26.565 - 90, 2);
    // end is exclusive: exactly at start+duration the cue is over
    expect(movementPoseAtTime([track], "el-1", 3000, F)).toEqual(p(2000, 1000, 90));
  });

  it("props (no faceTrajectory) just lerp from->to over the whole cue, no 200ms delay", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(0, 0, 0), p(4000, 2000, 90)),
    ]);
    // at 25% of the cue: eased progress 6.25% => 250/125, rotation 5.625
    const q = movementPoseAtTime([track], "el-1", 1000)!;
    expect(q.xMm).toBeCloseTo(250);
    expect(q.yMm).toBeCloseTo(125);
    expect(q.rotationDeg).toBeCloseTo(5.625);
    const mid = movementPoseAtTime([track], "el-1", 2000)!;
    expect(mid.xMm).toBeCloseTo(2000);
    expect(mid.yMm).toBeCloseTo(1000);
    expect(mid.rotationDeg).toBeCloseTo(45);
  });

  it("the 200ms turns happen BEFORE and AFTER the translation (rotate in place, then translate)", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(0, 0, 0), p(4000, 2000, 90)),
    ]);
    const F = { faceTrajectory: true };
    // during the first 200ms the marker turns in place: no translation yet
    const early = movementPoseAtTime([track], "el-1", 100, F)!;
    expect(early.xMm).toBe(0);
    expect(early.yMm).toBe(0);
    // heading atan2(2000,4000) = 26.565 => facing -63.435; halfway through the
    // eased 200ms window: lerp(0, -63.435, 0.5)
    expect(early.rotationDeg).toBeCloseTo(-31.7, 1);
    // at t=200ms the translation has not started yet (progress 0)
    expect(movementPoseAtTime([track], "el-1", 200, F)!.xMm).toBe(0);
    // midpoint of the translation window [200, 3800]: pos = 50% of the move
    const mid = movementPoseAtTime([track], "el-1", 2000, F)!;
    expect(mid.xMm).toBeCloseTo(2000);
    expect(mid.yMm).toBeCloseTo(1000);
    expect(mid.rotationDeg).toBeCloseTo(-63.435, 2);
    // last 200ms: already at the end position, turning to the end rotation
    const late = movementPoseAtTime([track], "el-1", 3900, F)!;
    expect(late.xMm).toBeCloseTo(4000);
    expect(late.yMm).toBeCloseTo(2000);
    expect(late.rotationDeg).toBeCloseTo((-63.435 + 90) / 2, 1);
  });

  it("turns to face the trajectory in the first 200ms and to the end rotation in the last 200ms", () => {
    // heading is 0 (+x) => facing rotation -90; start rotation 90, end 0
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(0, 0, 90), p(4000, 0, 0)),
    ]);
    const F = { faceTrajectory: true };
    // t=0: still the start rotation
    expect(movementPoseAtTime([track], "el-1", 0, F)!.rotationDeg).toBeCloseTo(90);
    // halfway through the first 200ms align window (eased): 90 -> -90 at 50% = 0
    expect(movementPoseAtTime([track], "el-1", 100, F)!.rotationDeg).toBeCloseTo(0);
    // at 200ms: facing the trajectory exactly
    expect(movementPoseAtTime([track], "el-1", 200, F)!.rotationDeg).toBeCloseTo(-90);
    // middle: still facing
    expect(movementPoseAtTime([track], "el-1", 2000, F)!.rotationDeg).toBeCloseTo(-90);
    // last 200ms: turning from facing (-90) to the end rotation (0),
    // halfway through the eased window => -45
    expect(movementPoseAtTime([track], "el-1", 3900, F)!.rotationDeg).toBeCloseTo(-45);
    // at the START of the leave window (t = D-200) still exactly facing —
    // no snap; near the cue end it approaches the end rotation via the
    // shortest arc
    expect(movementPoseAtTime([track], "el-1", 3800, F)!.rotationDeg).toBeCloseTo(-90);
    expect(movementPoseAtTime([track], "el-1", 3999, F)!.rotationDeg).toBeCloseTo(0, 0);
    // cue end is exclusive: the stored end pose is kept
    expect(movementPoseAtTime([track], "el-1", 4000, F)).toEqual(p(4000, 0, 0));
  });

  it("rotation NEVER changes while translating: constant facing rotation across the whole move window", () => {
    // cue 0..4000 from rot 90 to rot 180; heading 0 => facing -90
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(0, 0, 90), p(4000, 0, 180)),
    ]);
    const F = { faceTrajectory: true };
    // translation window is [200, 3800]: at t=2500 and t=3700 the marker is
    // STILL MOVING (x < 4000) and the rotation must still be exactly facing
    const mid1 = movementPoseAtTime([track], "el-1", 2500, F)!;
    expect(mid1.xMm).toBeLessThan(4000); // still moving
    expect(mid1.rotationDeg).toBeCloseTo(-90);
    const mid2 = movementPoseAtTime([track], "el-1", 3700, F)!;
    expect(mid2.xMm).toBeLessThan(4000); // still moving
    expect(mid2.rotationDeg).toBeCloseTo(-90);
    // only in the last 200ms (t >= 3800, already at the destination) does the
    // rotation turn towards the end rotation — and at the window start it is
    // still exactly facing (no snap/flicker at the boundary)
    const atBoundary = movementPoseAtTime([track], "el-1", 3800, F)!;
    expect(atBoundary.xMm).toBeCloseTo(4000); // arrived
    expect(atBoundary.rotationDeg).toBeCloseTo(-90); // still facing, no jump
    const late = movementPoseAtTime([track], "el-1", 3900, F)!;
    expect(late.xMm).toBeCloseTo(4000); // not moving anymore
    expect(late.rotationDeg).toBeCloseTo(-135); // halfway -90 -> 180 (shortest arc -90)
  });

  it("when the end rotation equals the facing rotation (default), the last 200ms is a no-op", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(0, 0, 90), p(4000, 0, -90)),
    ]);
    const F = { faceTrajectory: true };
    expect(movementPoseAtTime([track], "el-1", 200, F)!.rotationDeg).toBeCloseTo(-90);
    expect(movementPoseAtTime([track], "el-1", 2000, F)!.rotationDeg).toBeCloseTo(-90);
    expect(movementPoseAtTime([track], "el-1", 3900, F)!.rotationDeg).toBeCloseTo(-90);
  });

  it("keeps the start rotation on a zero-length move (no heading)", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 4000, p(500, 500, 45), p(500, 500, 45)),
    ]);
    expect(movementPoseAtTime([track], "el-1", 2000, { faceTrajectory: true })).toEqual(
      p(500, 500, 45),
    );
  });

  it("keeps the cue's end pose after the cue ends, until the next movement or the end of the timeline", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 1000, 2000, p(0, 0), p(2000, 0)),
      movementCue("b", "el-1", 10_000, 2000, p(2000, 0), p(4000, 0)),
    ]);
    // gap between the two cues: the first cue's "to" is kept
    expect(movementPoseAtTime([track], "el-1", 5000)).toEqual(p(2000, 0));
    expect(movementPoseAtTime([track], "el-1", 9999)).toEqual(p(2000, 0));
    // inside the second cue the SECOND cue interpolates (from its own from)
    expect(movementPoseAtTime([track], "el-1", 11_000)).toEqual(p(3000, 0));
  });

  it("resolves the correct pose when jumping instantly far ahead in the play", () => {
    const track = movementTrack("el-1", [
      movementCue("a", "el-1", 0, 2000, p(0, 0), p(1000, 0)),
      movementCue("b", "el-1", 5000, 2000, p(1000, 0), p(9000, 500, 180)),
    ]);
    // far beyond every cue (e.g. a 3-hour play): the LAST cue's end pose
    expect(movementPoseAtTime([track], "el-1", 3 * 3600 * 1000)).toEqual(p(9000, 500, 180));
    // far jump landing inside a cue interpolates it; rotation faces the
    // trajectory: heading atan2(500, 8000) = 3.576deg, facing = heading - 90
    const mid = movementPoseAtTime([track], "el-1", 6000, { faceTrajectory: true })!;
    expect(mid.xMm).toBeCloseTo(5000);
    expect(mid.yMm).toBeCloseTo(250);
    expect(mid.rotationDeg).toBeCloseTo(3.576 - 90, 2);
  });

  it("returns undefined before the first cue, and for unknown elements/tracks", () => {
    const track = movementTrack("el-1", [movementCue("a", "el-1", 5000, 2000, p(0, 0), p(1, 1))]);
    expect(movementPoseAtTime([track], "el-1", 0)).toBeUndefined();
    expect(movementPoseAtTime([track], "el-1", 4999)).toBeUndefined();
    expect(movementPoseAtTime([track], "el-2", 10_000)).toBeUndefined();
    expect(movementPoseAtTime([], "el-1", 10_000)).toBeUndefined();
    // lineAudio tracks never resolve a movement pose
    const lineTrack: Track = {
      ...movementTrack("el-1"),
      kind: "lineAudio",
      cues: [{ ...movementCue("a", "el-1", 0, 2000, p(0, 0), p(1, 1)), kind: "lineAudio" }],
    };
    expect(movementPoseAtTime([lineTrack], "el-1", 10_000)).toBeUndefined();
  });

  it("resolves correctly even when cues are stored out of order", () => {
    const track = movementTrack("el-1", [
      movementCue("b", "el-1", 10_000, 2000, p(2000, 0), p(4000, 0)),
      movementCue("a", "el-1", 1000, 2000, p(0, 0), p(2000, 0)),
    ]);
    expect(movementPoseAtTime([track], "el-1", 5000)).toEqual(p(2000, 0));
    expect(movementPoseAtTime([track], "el-1", 11_000)).toEqual(p(3000, 0));
    expect(movementPoseAtTime([track], "el-1", 20_000)).toEqual(p(4000, 0));
  });
});

function lineAudioTrack(
  speaker: string,
  cues: { lineId: string; startMs: number; durationMs: number }[],
): Track {
  const trackId = `line-${speaker}`;
  return {
    id: trackId,
    kind: "lineAudio",
    subjectId: speaker,
    label: speaker,
    color: "#000000",
    cues: cues.map((c) => ({
      id: `cue-line-${c.lineId}`,
      trackId,
      startMs: c.startMs,
      durationMs: c.durationMs,
      kind: "lineAudio" as const,
      data: { lineId: c.lineId },
      editable: false,
    })),
  };
}

describe("lineStartMsByLineId (#251)", () => {
  it("maps each line id to the start of its (first) lineAudio cue", () => {
    const tracks = [
      lineAudioTrack("c1", [
        { lineId: "l1", startMs: 0, durationMs: 1000 },
        { lineId: "l3", startMs: 2000, durationMs: 1000 },
      ]),
      lineAudioTrack("c2", [{ lineId: "l2", startMs: 1000, durationMs: 1000 }]),
    ];
    const map = lineStartMsByLineId(tracks);
    expect(map.get("l1")).toBe(0);
    expect(map.get("l2")).toBe(1000);
    expect(map.get("l3")).toBe(2000);
  });

  it("ignores movement cues even when they carry a lineId, and keeps the first cue on duplicate line ids", () => {
    const tracks: Track[] = [
      {
        id: "mv-1",
        kind: "movement",
        subjectId: "el-1",
        label: "el-1",
        color: "#000000",
        cues: [
          {
            id: "cue-mv",
            trackId: "mv-1",
            startMs: 500,
            durationMs: 100,
            kind: "movement" as const,
            data: { lineId: "l1" },
            editable: true,
          },
        ],
      },
      lineAudioTrack("c1", [
        { lineId: "l1", startMs: 1000, durationMs: 500 },
        { lineId: "l1", startMs: 5000, durationMs: 500 },
      ]),
    ];
    const map = lineStartMsByLineId(tracks);
    expect(map.get("l1")).toBe(1000);
    expect(map.size).toBe(1);
  });
});

describe("timestampForLine (#251)", () => {
  const linesOrder = ["h1", "l1", "d1", "l2", "l3", "h2", "d2"];
  const cueStart = new Map([
    ["l1", 0],
    ["l2", 1000],
    ["l3", 2000],
  ]);

  it("returns the line's own cue start for a speaking line", () => {
    expect(timestampForLine("l2", linesOrder, cueStart)).toBe(1000);
    expect(timestampForLine("l1", linesOrder, cueStart)).toBe(0);
  });

  it("maps a non-speaking line (heading, didascalie) to the NEXT speaking line's start", () => {
    expect(timestampForLine("h1", linesOrder, cueStart)).toBe(0);
    expect(timestampForLine("d1", linesOrder, cueStart)).toBe(1000);
    expect(timestampForLine("h2", linesOrder, cueStart)).toBe(2000);
  });

  it("falls back to the previous speaking line's start when none follows", () => {
    expect(timestampForLine("d2", linesOrder, cueStart)).toBe(2000);
  });

  it("returns undefined for an unknown line id or empty order", () => {
    expect(timestampForLine("nope", linesOrder, cueStart)).toBeUndefined();
    expect(timestampForLine("l1", [], cueStart)).toBeUndefined();
  });
});

describe("wordBoundaryMs (#69)", () => {
  // line A: 4 words, [1000, 5000); gap; line B: 2 words, [6000, 10000)
  // word i target = startMs + floor(i/W*durationMs) + 1 (lands strictly inside
  // the highlight's word-i interval, see lib doc)
  const cues = [
    { startMs: 1000, durationMs: 4000, text: "un deux trois quatre" },
    { startMs: 6000, durationMs: 4000, text: "cinq six" },
  ];
  // A word targets: 1000+floor(i*1000)+1 = 1001, 2001, 3001, 4001
  // B word targets: 6001, 8001

  it("next steps through every word in order, mid-word included", () => {
    expect(wordBoundaryMs(cues, 1000, "next")).toBe(1001); // cue start -> word 0
    expect(wordBoundaryMs(cues, 1001, "next")).toBe(2001); // word 0 -> word 1
    expect(wordBoundaryMs(cues, 2500, "next")).toBe(3001); // mid word 1 -> word 2
    expect(wordBoundaryMs(cues, 4001, "next")).toBe(6001); // last word of A -> first word of B
  });

  it("previous goes to the previous word target", () => {
    expect(wordBoundaryMs(cues, 2500, "previous")).toBe(2001); // mid word 1 -> word 1 target
    expect(wordBoundaryMs(cues, 2001, "previous")).toBe(1001); // word 1 -> word 0
    expect(wordBoundaryMs(cues, 1001, "previous")).toBeNull(); // nowhere before word 0 of A
  });

  it("crosses line boundaries backwards and forwards", () => {
    expect(wordBoundaryMs(cues, 6001, "previous")).toBe(4001); // first word of B -> last word of A
    expect(wordBoundaryMs(cues, 8001, "next")).toBeNull(); // last word of the last line: nowhere
    expect(wordBoundaryMs(cues, 500, "next")).toBe(1001); // before the first line -> first word
    expect(wordBoundaryMs(cues, 500, "previous")).toBeNull();
  });

  it("treats an inter-line gap as past the previous cue's words", () => {
    expect(wordBoundaryMs(cues, 5500, "next")).toBe(6001); // gap -> first word of B
    expect(wordBoundaryMs(cues, 5500, "previous")).toBe(4001); // gap -> last word of A
  });

  it("never skips a word: consecutive presses hit every word target in order", () => {
    // 6 words over 1s -> targets 1, 167, 334, 501, 667, 834
    const c = [{ startMs: 0, durationMs: 1000, text: "a b c d e f" }];
    const forward = [1, 167, 334, 501, 667, 834];
    let at = 0;
    for (const expected of forward) {
      expect(wordBoundaryMs(c, at, "next")).toBe(expected);
      at = expected;
    }
    expect(wordBoundaryMs(c, at, "next")).toBeNull();
    for (const expected of [...forward].reverse().slice(1)) {
      expect(wordBoundaryMs(c, at, "previous")).toBe(expected);
      at = expected;
    }
    expect(wordBoundaryMs(c, at, "previous")).toBeNull();
  });

  it("targets always land strictly inside the highlight's word interval", () => {
    // currentReadWordIndex shows word i when ceil(progress*W)-1 == i
    const c = [{ startMs: 0, durationMs: 1000, text: "a b c d e f" }];
    let at = 0;
    for (let i = 0; i < 6; i++) {
      at = wordBoundaryMs(c, at, "next")!;
      const progress = at / 1000;
      expect(Math.ceil(progress * 6) - 1).toBe(i);
    }
  });

  it("returns null when there are no readable cues", () => {
    expect(wordBoundaryMs([], 1000, "next")).toBeNull();
    expect(
      wordBoundaryMs([{ startMs: 0, durationMs: 1000, text: "— … ," }], 500, "next"),
    ).toBeNull();
    expect(wordBoundaryMs([{ startMs: 0, durationMs: 0, text: "un deux" }], 0, "next")).toBeNull();
  });
});

describe("per-cue timingSource (#211 amendment)", () => {
  const lines = [
    { id: "l1", type: "chartext", text: "un deux trois quatre", characters: ["c1"] },
    { id: "l2", type: "chartext", text: "cinq six sept huit", characters: ["c1"] },
  ];
  const characters = [{ id: "c1", label: "DORANTE" }];

  it("wpm cues (default) are derived from word count x wpm and stay read-only", () => {
    const tracks = buildLineTracks(lines, characters, { wpm: 120 });
    const cues = tracks[0].cues;
    // 4 words at 120 wpm = 2s
    expect(cues[0].durationMs).toBe(2000);
    expect(cues[0].timingSource).toBe("wpm");
    // always editable in the UI; the first edit flips the cue to manual
    expect(cues[0].editable).toBe(true);
    // second line starts after the first + gap
    expect(cues[1].startMs).toBe(2000 + LINE_GAP_MS);
  });

  it("recomputes wpm cue durations when the WPM changes", () => {
    const at120 = buildLineTracks(lines, characters, { wpm: 120 })[0].cues[0];
    const at60 = buildLineTracks(lines, characters, { wpm: 60 })[0].cues[0];
    expect(at120.durationMs).toBe(2000);
    expect(at60.durationMs).toBe(4000);
  });

  it("manual override pins startMs/durationMs, makes the cue editable, and shifts later lines", () => {
    const tracks = buildLineTracks(lines, characters, {
      wpm: 120,
      lineOverrides: { l1: { timingSource: "manual", startMs: 5000, durationMs: 8000 } },
    });
    const cues = tracks[0].cues;
    expect(cues[0].startMs).toBe(5000);
    expect(cues[0].durationMs).toBe(8000);
    expect(cues[0].timingSource).toBe("manual");
    expect(cues[0].editable).toBe(true);
    // l2 starts after the manual end + gap
    expect(cues[1].startMs).toBe(5000 + 8000 + LINE_GAP_MS);
    expect(cues[1].timingSource).toBe("wpm");
  });

  it("manual line collapses intra-line keyframes so the cue keeps the manual duration", () => {
    const longLine = {
      id: "l1",
      type: "chartext",
      text: "un deux trois quatre cinq, six sept huit neuf dix; onze douze treize quatorze quinze. seize",
      characters: ["c1"],
    };
    const tracks = buildLineTracks([longLine], characters, {
      wpm: 120,
      lineOverrides: { l1: { timingSource: "manual", durationMs: 9000 } },
    });
    expect(tracks[0].cues).toHaveLength(1);
    expect(tracks[0].cues[0].durationMs).toBe(9000);
  });
});

describe("no collisions on a line track (#211)", () => {
  const lines = [
    { id: "l1", type: "chartext", text: "un deux trois quatre", characters: ["c1"] },
    { id: "l2", type: "chartext", text: "cinq six sept huit", characters: ["c1"] },
    { id: "l3", type: "chartext", text: "neuf dix", characters: ["c1"] },
  ];
  const characters = [{ id: "c1", label: "DORANTE" }];

  it("a manual start earlier than the previous cue's end is clamped to the cursor", () => {
    // l1: 4 words at 120wpm = 2000ms; l2 manual pinned at 500ms would overlap
    const tracks = buildLineTracks(lines, characters, {
      wpm: 120,
      lineOverrides: { l2: { timingSource: "manual", startMs: 500, durationMs: 1000 } },
    });
    const cues = tracks[0].cues;
    expect(cues[1].startMs).toBe(2000); // max(pinned 500, cursor 2000): no overlap with l1
    expect(cues[1].startMs).toBeGreaterThanOrEqual(cues[0].startMs + cues[0].durationMs);
    expect(cues[1].startMs + cues[1].durationMs).toBeLessThanOrEqual(cues[2].startMs);
  });

  it("clampLineRangeToTrack keeps the edited cue between its neighbors", () => {
    const tracks = buildLineTracks(lines, characters, { wpm: 120 });
    const track = tracks[0];
    // l2 is at 2500..4500 (2000+gap, 2000 dur). Try to start it at 0 (overlapping l1)
    const clamped = clampLineRangeToTrack(track, track.cues[1].id, 0, 2000);
    expect(clamped.startMs).toBe(track.cues[0].startMs + track.cues[0].durationMs);
    // try to extend l2's end past l3's start
    const clamped2 = clampLineRangeToTrack(track, track.cues[1].id, track.cues[1].startMs, 99999);
    expect(clamped2.startMs + clamped2.durationMs).toBeLessThanOrEqual(track.cues[2].startMs);
  });
});

describe("gap preservation on non-pin edits (#211)", () => {
  const lines = [
    { id: "l1", type: "chartext", text: "un deux trois quatre", characters: ["c1"] },
    { id: "l2", type: "chartext", text: "cinq six sept huit", characters: ["c1"] },
    { id: "l3", type: "chartext", text: "neuf dix", characters: ["c1"] },
  ];
  const characters = [{ id: "c1", label: "DORANTE" }];

  it("a later manual cue WITHOUT a pinned start follows the cursor, keeping the gap constant when an earlier cue shrinks", () => {
    // l2 manual, short; l3 manual with duration only (its startMs was cleared
    // by a non-pin edit of l2)
    const tracks = buildLineTracks(lines, characters, {
      wpm: 120,
      lineOverrides: {
        l2: { timingSource: "manual", startMs: 2000, durationMs: 1000 },
        l3: { timingSource: "manual", durationMs: 500 },
      },
    });
    const cues = tracks[0].cues;
    // l1: 0..2000; l2: 2000..3000; l3 follows cursor + gap = 3500 (gap preserved)
    expect(cues[2].startMs).toBe(3000 + LINE_GAP_MS);
    expect(cues[2].durationMs).toBe(500);
  });

  it("a later manual cue WITH a pinned start stays put (pin mode: gap absorbs)", () => {
    const tracks = buildLineTracks(lines, characters, {
      wpm: 120,
      lineOverrides: {
        l2: { timingSource: "manual", startMs: 2000, durationMs: 1000 },
        l3: { timingSource: "manual", startMs: 9000, durationMs: 500 },
      },
    });
    const cues = tracks[0].cues;
    expect(cues[2].startMs).toBe(9000); // pinned, gap grew
  });
});

describe("paintCueKindIcon (#211)", () => {
  function mockCtx() {
    const calls: { method: string; args: unknown[] }[] = [];
    const ctx = new Proxy(
      {},
      {
        get:
          (_t, prop) =>
          (...args: unknown[]) => {
            calls.push({ method: String(prop), args });
          },
        set: (_t, prop, v) => {
          calls.push({ method: `set:${String(prop)}`, args: [v] });
          return true;
        },
      },
    );
    return { ctx: ctx as never, calls };
  }

  it("lineAudio draws a speech bubble (rect + tail + text lines)", () => {
    const { ctx, calls } = mockCtx();
    paintCueKindIcon(ctx, "lineAudio", 4, 30);
    expect(calls.some((c) => c.method === "rect" && c.args[0] === 4.5)).toBe(true);
    // two text lines inside the bubble
    const lineTos = calls.filter((c) => c.method === "lineTo").length;
    expect(lineTos).toBeGreaterThanOrEqual(4); // tail (2) + text lines (2)
    expect(calls.some((c) => c.method === "stroke")).toBe(true);
  });

  it("movement draws a start dot (filled arc) and an arrow (shaft + head)", () => {
    const { ctx, calls } = mockCtx();
    paintCueKindIcon(ctx, "movement", 4, 30);
    expect(calls.some((c) => c.method === "arc" && c.args[0] === 5.6 && c.args[2] === 1.4)).toBe(
      true,
    );
    expect(calls.some((c) => c.method === "fill")).toBe(true);
    // shaft + arrow head = 3 lineTo segments
    expect(calls.filter((c) => c.method === "lineTo").length).toBe(3);
  });
});

describe("movementCoveringAtMs / lastMovementEndedAtMs (#293)", () => {
  const tracks: Track[] = [
    {
      id: "track-move-el-1",
      kind: "movement",
      subjectId: "el-1",
      label: "DORANTE",
      color: "#3b82f6",
      cues: [
        {
          id: "m1",
          trackId: "track-move-el-1",
          startMs: 1000,
          durationMs: 2000,
          kind: "movement",
          editable: true,
          data: {
            elementId: "el-1",
            from: { xMm: 0, yMm: 0, rotationDeg: 0 },
            to: { xMm: 1000, yMm: 0, rotationDeg: 0 },
          },
        },
        {
          id: "m2",
          trackId: "track-move-el-1",
          startMs: 5000,
          durationMs: 1000,
          kind: "movement",
          editable: true,
          data: {
            elementId: "el-1",
            from: { xMm: 1000, yMm: 0, rotationDeg: 0 },
            to: { xMm: 2000, yMm: 0, rotationDeg: 0 },
          },
        },
      ],
    },
  ];

  it("movementCoveringAtMs returns the cue spanning ms (inside only, not at end)", () => {
    expect(movementCoveringAtMs(tracks, "el-1", 500)?.id).toBeUndefined();
    expect(movementCoveringAtMs(tracks, "el-1", 1000)?.id).toBe("m1");
    expect(movementCoveringAtMs(tracks, "el-1", 2999)?.id).toBe("m1");
    expect(movementCoveringAtMs(tracks, "el-1", 3000)?.id).toBeUndefined(); // ended
    expect(movementCoveringAtMs(tracks, "el-1", 5500)?.id).toBe("m2");
    expect(movementCoveringAtMs(tracks, "other", 1500)?.id).toBeUndefined();
  });

  it("lastMovementEndedAtMs returns the latest cue ended at or before ms", () => {
    expect(lastMovementEndedAtMs(tracks, "el-1", 500)?.id).toBeUndefined();
    expect(lastMovementEndedAtMs(tracks, "el-1", 3000)?.id).toBe("m1"); // kept pose region
    expect(lastMovementEndedAtMs(tracks, "el-1", 4999)?.id).toBe("m1");
    expect(lastMovementEndedAtMs(tracks, "el-1", 5500)?.id).toBeUndefined(); // inside m2
    expect(lastMovementEndedAtMs(tracks, "el-1", 6000)?.id).toBe("m2");
  });
});
