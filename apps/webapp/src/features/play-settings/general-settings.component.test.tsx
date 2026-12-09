import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import GeneralSettings from "./general-settings.component";

vi.mock("../play-admin/play.context", () => ({
  usePlayContext: () => ({
    isOk: () => true,
    dataOrThrow: () => ({
      details: {
        uri: "play-uri",
        title: "My play",
        createdDate: new Date(2026, 0, 1),
        lastModifiedDate: new Date(2026, 0, 2),
      },
    }),
  }),
}));

vi.mock("./delete-play-dialog.component", () => ({ default: () => null }));

describe("GeneralSettings (#298)", () => {
  afterEach(() => cleanup());

  it("the play title input is readOnly (display-only): no value-without-onChange warning", () => {
    render(<GeneralSettings />);
    const input = screen.getByDisplayValue("My play") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("onChange")).toBeNull();
  });
});
