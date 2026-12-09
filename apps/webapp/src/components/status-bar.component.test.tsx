import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatusBar, StatusBarView, formatSaveTime, statusKeyOf } from "./status-bar.component";
import {
  StatusBarProvider,
  aggregateSaveStates,
  useRegisterStatusBarSaveState,
  DEFAULT_SAVE_STATE,
  type StatusBarSaveState,
} from "./status-bar.context";

const savedAt = new Date(2026, 11, 6, 14, 32, 5);
const withSaved = (over: Partial<StatusBarSaveState> = {}): StatusBarSaveState => ({
  ...DEFAULT_SAVE_STATE,
  lastSavedAt: savedAt,
  ...over,
});

describe("StatusBarView (#290)", () => {
  afterEach(() => cleanup());

  it("always shows Last saved at … plus the All saved status with a check icon", () => {
    render(<StatusBarView saveState={withSaved()} />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain(`Last saved at ${formatSaveTime(savedAt)}`);
    expect(bar.textContent).toContain("All saved");
    // greyscale status icon: the check (class contains the icon key)
    expect(bar.querySelector('[class*="statusSaved"]')).toBeTruthy();
    // no colored dot anymore
    expect(bar.querySelector('[class*="dot"]')).toBeNull();
  });

  it("shows Unsaved changes with a star icon when dirty", () => {
    render(<StatusBarView saveState={withSaved({ unsaved: true })} />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Unsaved changes");
    expect(bar.querySelector('[class*="statusUnsaved"]')).toBeTruthy();
    // the last-saved time is still displayed
    expect(bar.textContent).toContain("Last saved at");
  });

  it("shows Saving with the rotating-circle icon while saving (takes precedence over unsaved)", () => {
    render(<StatusBarView saveState={withSaved({ saving: true, unsaved: true })} />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Saving");
    expect(bar.querySelector('[class*="statusSaving"]')).toBeTruthy();
    expect(bar.textContent).not.toContain("Unsaved changes");
  });

  it("shows Failed saving with a warning triangle on error (top precedence), message as tooltip", () => {
    render(
      <StatusBarView saveState={withSaved({ saving: true, saveError: "boom", unsaved: true })} />,
    );
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Failed saving");
    expect(bar.querySelector('[class*="statusError"]')).toBeTruthy();
    const status = bar.querySelector('[class*="status"]') as HTMLElement;
    expect(status.title).toContain("boom");
  });

  it("keeps the mode label on the left and the save state on the right", () => {
    render(<StatusBarView saveState={withSaved()} modeLabel="Default" />);
    const bar = screen.getByRole("status");
    expect(bar.firstElementChild!.textContent).toBe("Default");
    expect(bar.lastElementChild!.textContent).toContain("Last saved at");
  });

  it("statusKeyOf precedence: error > saving > unsaved > saved", () => {
    expect(statusKeyOf(withSaved())).toBe("statusSaved");
    expect(statusKeyOf(withSaved({ unsaved: true }))).toBe("statusUnsaved");
    expect(statusKeyOf(withSaved({ saving: true }))).toBe("statusSaving");
    expect(statusKeyOf(withSaved({ saveError: "x" }))).toBe("statusError");
  });
});

describe("aggregateSaveStates — the saved status is global across tabs (#290)", () => {
  it("saving/unsaved/error if ANY source has it; the latest lastSavedAt wins", () => {
    const older = new Date(2026, 11, 6, 10, 0, 0);
    const newer = new Date(2026, 11, 6, 12, 0, 0);
    const agg = aggregateSaveStates([
      { saving: false, saveError: null, lastSavedAt: newer, unsaved: false },
      { saving: true, saveError: null, lastSavedAt: older, unsaved: true },
    ]);
    expect(agg.saving).toBe(true);
    expect(agg.unsaved).toBe(true);
    expect(agg.lastSavedAt).toBe(newer);
    expect(aggregateSaveStates([])).toEqual(DEFAULT_SAVE_STATE);
  });
});

describe("StatusBar context wiring (#290)", () => {
  afterEach(() => cleanup());

  function Harness(props: { source: string; saveState: StatusBarSaveState }) {
    useRegisterStatusBarSaveState(props.source, props.saveState);
    return null;
  }

  it("aggregates two registered tabs: latest lastSavedAt is kept globally", () => {
    const older = new Date(2026, 11, 6, 9, 5, 0);
    const newer = new Date(2026, 11, 6, 15, 30, 0);
    render(
      <StatusBarProvider>
        <Harness source="script" saveState={withSaved({ lastSavedAt: older })} />
        <Harness source="blocking" saveState={withSaved({ lastSavedAt: newer })} />
        <StatusBar />
      </StatusBarProvider>,
    );
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain(`Last saved at ${formatSaveTime(newer)}`);
    expect(bar.textContent).toContain("All saved");
  });

  it("unregistering one tab keeps the other tab's state (no reset when switching tabs)", () => {
    function Page(props: { withBlocking: boolean }) {
      return (
        <>
          <Harness source="script" saveState={withSaved({ unsaved: true })} />
          {props.withBlocking ? <Harness source="blocking" saveState={withSaved()} /> : null}
        </>
      );
    }
    const { rerender } = render(
      <StatusBarProvider>
        <Page withBlocking />
        <StatusBar />
      </StatusBarProvider>,
    );
    expect(screen.getByRole("status").textContent).toContain("Unsaved changes");
    // switch tab: blocking unmounts, script stays — still unsaved, still saved-at
    rerender(
      <StatusBarProvider>
        <Page withBlocking={false} />
        <StatusBar />
      </StatusBarProvider>,
    );
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Unsaved changes");
    expect(bar.textContent).toContain("Last saved at");
  });
});
