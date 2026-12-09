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

  it("always shows Last saved at … with the floppy+check icon on its left; no status text label", () => {
    render(<StatusBarView saveState={withSaved()} />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain(`Last saved at ${formatSaveTime(savedAt)}`);
    // icon-only status: floppy+check, exposed as aria-label, no visible text
    const status = screen.getByRole("img", { name: "All saved" });
    expect(status.querySelector('[class*="statusSaved"]')).toBeTruthy();
    expect(bar.textContent).not.toContain("All saved");
    // no colored dot anymore
    expect(bar.querySelector('[class*="dot"]')).toBeNull();
    // icon is LEFT of the Last saved time (inside the right-side saveState)
    const saveState = bar.lastElementChild!.lastElementChild!;
    expect(saveState.firstElementChild).toBe(status);
    expect(saveState.lastElementChild!.textContent).toContain("Last saved at");
  });

  it("floppy+dot icon (aria-label Unsaved changes) when dirty; time still displayed", () => {
    render(<StatusBarView saveState={withSaved({ unsaved: true })} />);
    const bar = screen.getByRole("status");
    const status = screen.getByRole("img", { name: "Unsaved changes" });
    expect(status.querySelector('[class*="statusUnsaved"]')).toBeTruthy();
    expect(bar.textContent).toContain("Last saved at");
  });

  it("floppy+spinner icon while saving (takes precedence over unsaved)", () => {
    render(<StatusBarView saveState={withSaved({ saving: true, unsaved: true })} />);
    const status = screen.getByRole("img", { name: "Saving" });
    expect(status.querySelector('[class*="statusSaving"]')).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Unsaved changes" })).toBeNull();
  });

  it("floppy+warning icon on error (top precedence), error message as tooltip", () => {
    render(
      <StatusBarView saveState={withSaved({ saving: true, saveError: "boom", unsaved: true })} />,
    );
    const status = screen.getByRole("img", { name: "Failed saving" });
    expect(status.querySelector('[class*="statusError"]')).toBeTruthy();
    expect(status.title).toContain("boom");
  });

  it("stacks the mode item on the right, just left of the save status", () => {
    render(
      <StatusBarView
        saveState={withSaved()}
        modeItem={{ icon: "command", label: "Playback", hint: "(ESC to exit)" }}
      />,
    );
    const bar = screen.getByRole("status");
    const right = bar.lastElementChild!;
    // mode item first, save status second, both on the right side
    expect(right.children).toHaveLength(2);
    expect(right.firstElementChild!.textContent).toContain("Playback");
    expect(right.firstElementChild!.textContent).toContain("(ESC to exit)");
    expect(right.firstElementChild!.querySelector('[class*="command"]')).toBeTruthy();
    expect(right.lastElementChild!.textContent).toContain("Last saved at");
    // nothing on the left
    expect(bar.firstElementChild).toBe(right);
  });

  it("formatSaveTime renders a full DD/MM/YY HH:MM:SS date", () => {
    expect(formatSaveTime(new Date(2026, 11, 9, 8, 5, 3))).toBe("09/12/26 08:05:03");
    expect(formatSaveTime(new Date(2027, 0, 1, 23, 59, 59))).toBe("01/01/27 23:59:59");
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
    expect(screen.getByRole("img", { name: "All saved" })).toBeTruthy();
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
    expect(screen.getByRole("img", { name: "Unsaved changes" })).toBeTruthy();
    // switch tab: blocking unmounts, script stays — still unsaved, still saved-at
    rerender(
      <StatusBarProvider>
        <Page withBlocking={false} />
        <StatusBar />
      </StatusBarProvider>,
    );
    expect(screen.getByRole("img", { name: "Unsaved changes" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Last saved at");
  });
});
