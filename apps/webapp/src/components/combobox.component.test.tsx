import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

  it("renders an option's prefix on its left in the dropdown AND in the closed value (#211)", () => {
    const withPrefix = [
      { id: "a", label: "Alpha", prefix: <span data-testid="prefix-a">PA</span> },
      { id: "b", label: "Beta" },
    ];
    render(<Combobox options={withPrefix} value="a" onChange={vi.fn()} ariaLabel="Pick" />);
    // closed value shows the selected option's prefix on the left of the label
    const btn = screen.getByRole("button", { name: "Pick" });
    expect(within(btn).getByTestId("prefix-a")).toBeTruthy();
    expect(btn.textContent).toContain("Alpha");
    // dropdown option row shows it too, before the label
    fireEvent.click(btn);
    const opt = screen.getByRole("option", { name: /Alpha/ });
    within(opt).getByTestId("prefix-a");
    expect(opt.firstElementChild!.textContent).toBe("PA");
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
