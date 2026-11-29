import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Button from "./button.component";

describe("Button", () => {
  afterEach(() => cleanup());

  it("icon-only button exposes aria-label and native tooltip (title)", () => {
    render(<Button icon="play" ariaLabel="Play" title="Play" onClick={vi.fn()} />);
    const btn = screen.getByRole("button", { name: "Play" });
    expect(btn.getAttribute("title")).toBe("Play");
  });

  it("active prop renders the pushed-down state and aria-pressed", () => {
    const onClick = vi.fn();
    render(<Button icon="play" ariaLabel="Pause" active onClick={onClick} />);
    const btn = screen.getByRole("button", { name: "Pause" });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.className).toMatch(/active/);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
  });
});
