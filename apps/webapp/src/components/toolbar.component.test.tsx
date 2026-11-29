import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Toolbar from "./toolbar.component";

describe("Toolbar", () => {
  afterEach(() => cleanup());

  it("falls back to the label as tooltip when no tooltip is given", () => {
    render(
      <Toolbar
        definition={{
          items: [{ id: "a", label: "Undo", icon: "undo", disabled: false, onAction: vi.fn() }],
        }}
      />,
    );
    expect(screen.getByRole("button", { name: /Undo/ }).getAttribute("title")).toBe("Undo");
  });

  it("uses the explicit tooltip when provided", () => {
    render(
      <Toolbar
        definition={{
          items: [
            {
              id: "b",
              label: "Playback",
              icon: "voiceRecording",
              disabled: false,
              tooltip: "Show the playback panel",
              onAction: vi.fn(),
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole("button", { name: /Playback/ }).getAttribute("title")).toBe(
      "Show the playback panel",
    );
  });
});
