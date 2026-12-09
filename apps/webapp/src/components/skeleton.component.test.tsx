import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import Skeleton from "./skeleton.component";

describe("Skeleton block variant (#300)", () => {
  afterEach(() => cleanup());

  it("variant=block renders a single shimmering rectangle with the given class", () => {
    const { container } = render(<Skeleton variant="block" className="my-row" />);
    const block = container.firstElementChild!;
    expect(block.getAttribute("aria-hidden")).toBe("true");
    expect(block.className).toContain("my-row");
    expect(block.querySelector('[class*="lines"]')).toBeNull(); // not the card layout
    expect(container.querySelector('[class*="block"]')).toBe(block);
  });
});
