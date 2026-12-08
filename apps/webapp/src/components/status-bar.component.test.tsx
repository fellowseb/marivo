import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatusBar, StatusBarView, formatSaveTime } from "./status-bar.component";
import {
  StatusBarProvider,
  useRegisterStatusBarSaveState,
  DEFAULT_SAVE_STATE,
  type StatusBarSaveState,
} from "./status-bar.context";

describe("StatusBarView (#290)", () => {
  afterEach(() => cleanup());

  it("shows the last saved time when persisted", () => {
    render(
      <StatusBarView
        saveState={{ ...DEFAULT_SAVE_STATE, lastSavedAt: new Date(2026, 11, 6, 14, 32, 5) }}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      `Last saved at ${formatSaveTime(new Date(2026, 11, 6, 14, 32, 5))}`,
    );
  });

  it("shows Saving… while a save is in flight (takes precedence over last saved)", () => {
    render(
      <StatusBarView
        saveState={{
          saving: true,
          saveError: null,
          lastSavedAt: new Date(2026, 11, 6, 14, 32, 5),
          unsaved: true,
        }}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Saving");
    expect(screen.getByRole("status").textContent).not.toContain("Last saved");
  });

  it("shows Unsaved changes when dirty and not saving", () => {
    render(<StatusBarView saveState={{ ...DEFAULT_SAVE_STATE, unsaved: true }} />);
    expect(screen.getByRole("status").textContent).toContain("Unsaved changes");
  });

  it("shows the save error and takes precedence over everything", () => {
    render(
      <StatusBarView
        saveState={{
          saving: true,
          saveError: "boom",
          lastSavedAt: new Date(),
          unsaved: true,
        }}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Save failed");
    expect(screen.getByRole("status").textContent).toContain("boom");
  });

  it("renders nothing on the left when nothing is known yet, and shows the mode label on the left", () => {
    render(<StatusBarView saveState={DEFAULT_SAVE_STATE} modeLabel="Default" />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toBe("Default");
  });

  it("shows the save state on the RIGHT side, after the mode label (#290)", () => {
    render(
      <StatusBarView
        saveState={{ ...DEFAULT_SAVE_STATE, lastSavedAt: new Date(2026, 11, 6, 14, 32, 5) }}
        modeLabel="Default"
      />,
    );
    const bar = screen.getByRole("status");
    expect(bar.firstElementChild!.textContent).toBe("Default");
    expect(bar.lastElementChild!.textContent).toContain("Last saved at");
  });
});

describe("StatusBar context wiring (#290)", () => {
  afterEach(() => cleanup());

  function Harness(props: { saveState: StatusBarSaveState }) {
    useRegisterStatusBarSaveState(props.saveState);
    return <StatusBar />;
  }

  it("a page registering its save state shows up in the connected StatusBar", () => {
    render(
      <StatusBarProvider>
        <Harness
          saveState={{ ...DEFAULT_SAVE_STATE, lastSavedAt: new Date(2026, 11, 6, 9, 5, 0) }}
        />
      </StatusBarProvider>,
    );
    expect(screen.getByRole("status").textContent).toContain("Last saved at");
  });

  it("resets to the default (empty) state when the page unmounts", () => {
    function Page() {
      useRegisterStatusBarSaveState({ ...DEFAULT_SAVE_STATE, unsaved: true });
      return null;
    }
    const { rerender } = render(
      <StatusBarProvider>
        <Page />
        <StatusBar />
      </StatusBarProvider>,
    );
    expect(screen.getByRole("status").textContent).toContain("Unsaved changes");
    rerender(
      <StatusBarProvider>
        <StatusBar />
      </StatusBarProvider>,
    );
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
