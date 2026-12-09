import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LoadingSpinner } from "./loading-spinner.component";

describe("LoadingSpinner (#300)", () => {
  afterEach(() => cleanup());

  it("renders a role=status spinner with the spinning icon and label", () => {
    const { container } = render(<LoadingSpinner label="Loading…" />);
    const el = screen.getByRole("status");
    expect(el.getAttribute("aria-label")).toBe("Loading…");
    expect(el.textContent).toContain("Loading…");
    // the statusSaving icon class carries the spin animation
    expect(container.querySelector('[class*="statusSaving"]')).toBeTruthy();
  });

  it("works without a label", () => {
    render(<LoadingSpinner />);
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
