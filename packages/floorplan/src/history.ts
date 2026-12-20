/**
 * Snapshot-based undo/redo. `History<T>` is a generic state stack;
 * `FloorplanHistory` wires it to a `Floorplan` via its JSON snapshots.
 */

import { Floorplan, type FloorplanJSON } from "./floorplan.ts";

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private present: T;

  constructor(
    initial: T,
    private readonly limit: number = 100,
  ) {
    this.present = initial;
  }

  get current(): T {
    return this.present;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Record a new state. Clears the redo stack and drops the oldest entries
   * beyond `limit`.
   */
  push(state: T): void {
    this.past.push(this.present);
    if (this.past.length > this.limit) {
      this.past.splice(0, this.past.length - this.limit);
    }
    this.present = state;
    this.future = [];
  }

  /** Step back. Returns the restored state, or null when nothing to undo. */
  undo(): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(this.present);
    this.present = previous;
    return this.present;
  }

  /** Step forward. Returns the restored state, or null when nothing to redo. */
  redo(): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(this.present);
    this.present = next;
    return this.present;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}

/**
 * Undo/redo for a `Floorplan`. Call `record()` after each committed
 * mutation (addWall, dragVertex, splitWall, deleteWall, translateWall...),
 * then `undo()` / `redo()` to step through snapshots. Room and wall
 * identities are preserved across restores.
 */
export class FloorplanHistory<
  TWallData = Record<string, unknown>,
  TRoomData = Record<string, unknown>,
> {
  private readonly history: History<FloorplanJSON<TWallData, TRoomData>>;

  constructor(
    readonly floorplan: Floorplan<TWallData, TRoomData>,
    limit: number = 100,
  ) {
    this.history = new History(floorplan.snapshot(), limit);
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  /** Record the current floorplan state as a new history entry. */
  record(): void {
    this.history.push(this.floorplan.snapshot());
  }

  undo(): boolean {
    const snapshot = this.history.undo();
    if (!snapshot) return false;
    this.floorplan.restore(snapshot);
    return true;
  }

  redo(): boolean {
    const snapshot = this.history.redo();
    if (!snapshot) return false;
    this.floorplan.restore(snapshot);
    return true;
  }
}
