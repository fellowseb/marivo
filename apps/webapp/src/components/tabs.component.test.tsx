import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Tabs from "./tabs.component";

const tabs = [
  { name: "First", ContentComponent: <div>first content</div> },
  { name: "Second", ContentComponent: <div>second content</div> },
];

describe("Tabs (issue 325)", () => {
  afterEach(() => cleanup());

  it("renders all tab names with the first tab's content active", () => {
    render(<Tabs tabs={tabs} />);
    expect(screen.getByText("First")).toBeTruthy();
    expect(screen.getByText("Second")).toBeTruthy();
    expect(screen.getByText("first content")).toBeTruthy();
    expect(screen.queryByText("second content")).toBeNull();
  });

  it("switches content on tab click and reports onTabChange", () => {
    const onTabChange = vi.fn();
    render(<Tabs tabs={tabs} onTabChange={onTabChange} />);
    fireEvent.click(screen.getByText("Second"));
    expect(onTabChange).toHaveBeenCalledWith(1);
    expect(screen.getByText("second content")).toBeTruthy();
    expect(screen.queryByText("first content")).toBeNull();
  });

  it("honours the activeTab prop", () => {
    render(<Tabs tabs={tabs} activeTab={1} />);
    expect(screen.getByText("second content")).toBeTruthy();
  });
});
