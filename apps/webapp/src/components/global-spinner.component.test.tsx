import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import GlobalSpinner from "./global-spinner.component";

describe("GlobalSpinner", () => {
  afterEach(() => cleanup());

  it("renders the loader section with the pre-rendered M mark (issue 325)", () => {
    const { container } = render(<GlobalSpinner />);
    const section = container.querySelector("section.loader");
    expect(section).toBeTruthy();
    expect(section?.getAttribute("role")).toBe("status");
    // the loading circle stays a CSS background; the center is the
    // pre-rendered M image (no live text -> no webfont flicker)
    const mark = container.querySelector("img.loader-mark");
    expect(mark).toBeTruthy();
    expect(mark?.getAttribute("src")).toBe("/loader-mark.png");
  });
});
