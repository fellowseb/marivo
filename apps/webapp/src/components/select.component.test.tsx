import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Select, { SELECT_ROW_HEIGHT_PX, type SelectItem } from "./select.component";

const items: SelectItem[] = [
  { id: "a", label: "Alpha", prefix: "├─ " },
  { id: "b", label: "Beta", selected: true },
  { id: "c", label: "Gamma" },
];

describe("Select", () => {
  afterEach(() => cleanup());

  it("renders items as buttons with prefix and label", () => {
    render(<Select items={items} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "├─ Alpha" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Beta" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gamma" })).toBeTruthy();
  });

  it("calls onSelect with the item id when clicked", () => {
    const onSelect = vi.fn();
    render(<Select items={items} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Gamma" }));
    expect(onSelect).toHaveBeenCalledWith("c");
  });

  it("marks the selected item with aria-pressed and the active class", () => {
    render(<Select items={items} onSelect={vi.fn()} />);
    const selected = screen.getByRole("button", { name: "Beta" });
    expect(selected.getAttribute("aria-pressed")).toBe("true");
    expect(selected.className).toMatch(/itemActive/);
    const other = screen.getByRole("button", { name: "Gamma" });
    expect(other.getAttribute("aria-pressed")).toBe("false");
    expect(other.className).not.toMatch(/itemActive/);
  });

  it("renders without onSelect (non-interactive list)", () => {
    render(<Select items={items} />);
    const btn = screen.getByRole("button", { name: "Beta" });
    fireEvent.click(btn);
    expect(btn.getAttribute("aria-pressed")).toBe("true");
  });

  it("reserves space for 5 rows by default and scrolls beyond (min/max height)", () => {
    render(<Select items={items} onSelect={vi.fn()} />);
    const list = screen.getByRole("list");
    const expected = `${5 * SELECT_ROW_HEIGHT_PX + 8}px`;
    expect(list.style.minHeight).toBe(expected);
    expect(list.style.maxHeight).toBe(expected);
  });

  it("honours the rows prop", () => {
    render(<Select items={items} onSelect={vi.fn()} rows={6} />);
    const list = screen.getByRole("list");
    expect(list.style.minHeight).toBe(`${6 * SELECT_ROW_HEIGHT_PX + 8}px`);
  });

  it("is TAB-aware: only the selected item is a tab stop", () => {
    render(<Select items={items} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "├─ Alpha" }).tabIndex).toBe(-1);
    expect(screen.getByRole("button", { name: "Beta" }).tabIndex).toBe(0);
    expect(screen.getByRole("button", { name: "Gamma" }).tabIndex).toBe(-1);
  });

  it("falls back to the first item as tab stop when nothing is selected", () => {
    render(<Select items={items.map((i) => ({ ...i, selected: false }))} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "├─ Alpha" }).tabIndex).toBe(0);
    expect(screen.getByRole("button", { name: "Beta" }).tabIndex).toBe(-1);
  });
});
