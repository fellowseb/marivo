import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DotLoader } from "./dot-loader.component";

describe("DotLoader (#300)", () => {
  afterEach(() => cleanup());

  it("renders a role=status loader with three dots and the label", () => {
    const { container } = render(<DotLoader size="large" label="Loading…" />);
    const el = screen.getByRole("status");
    expect(el.getAttribute("aria-label")).toBe("Loading…");
    expect(el.textContent).toContain("Loading…");
    // three dots inside the dots row (the row container itself also matches "dot")
    expect(container.querySelector('[class*="dots"]')!.children).toHaveLength(3);
    // large variant applied
    expect(container.querySelector('[class*="large"]')).toBeTruthy();
  });

  it("defaults to medium size and works without a label", () => {
    const { container } = render(<DotLoader />);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(container.querySelector('[class*="medium"]')).toBeTruthy();
    expect(container.querySelector('[class*="large"]')).toBeNull();
  });
});
