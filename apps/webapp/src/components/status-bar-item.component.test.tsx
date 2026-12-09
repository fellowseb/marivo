import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatusBarItem } from "./status-bar-item.component";

describe("StatusBarItem (#293)", () => {
  afterEach(() => cleanup());

  it("renders the icon and the label", () => {
    const { container } = render(<StatusBarItem icon="command" label="Playback" />);
    expect(container.textContent).toContain("Playback");
    expect(container.querySelector('[class*="command"]')).toBeTruthy();
  });

  it("renders the optional hint after the label, and the title as tooltip", () => {
    const { container } = render(
      <StatusBarItem
        icon="command"
        label="Movement cue selected"
        hint="(ESC to exit)"
        title="Mode"
      />,
    );
    const item = container.firstElementChild!;
    expect(item.textContent).toBe("Movement cue selected(ESC to exit)");
    expect(item.getAttribute("title")).toBe("Mode");
    // hint is a distinct muted span
    expect(item.querySelector('[class*="hint"]')!.textContent).toBe("(ESC to exit)");
  });

  it("omits the hint span when no hint is given", () => {
    const { container } = render(<StatusBarItem icon="command" label="Default" />);
    expect(container.querySelector('[class*="hint"]')).toBeNull();
    expect(screen.getByText("Default")).toBeTruthy();
  });
});
