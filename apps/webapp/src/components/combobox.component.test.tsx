import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Combobox from "./combobox.component";

const options = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
];

describe("Combobox", () => {
  afterEach(() => cleanup());

  it("shows the selected option and opens the dropdown on click", () => {
    render(<Combobox options={options} value="b" onChange={vi.fn()} ariaLabel="Pick" />);
    const btn = screen.getByRole("button", { name: "Pick" });
    expect(btn.textContent).toContain("Beta");
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(btn);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(screen.getByRole("option", { name: "Beta" }).getAttribute("aria-selected")).toBe("true");
  });

  it("calls onChange and closes when an option is clicked", () => {
    const onChange = vi.fn();
    render(<Combobox options={options} value="a" onChange={onChange} ariaLabel="Pick" />);
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    fireEvent.click(screen.getByRole("option", { name: "Beta" }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Escape and on outside click", () => {
    render(<Combobox options={options} value="a" onChange={vi.fn()} ariaLabel="Pick" />);
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
