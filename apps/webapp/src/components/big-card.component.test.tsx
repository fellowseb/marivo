import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import BigCard from "./big-card.component";

function renderCard(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe("BigCard", () => {
  afterEach(() => cleanup());

  it("renders as a link with icon and title when `to` is set", () => {
    renderCard(<BigCard to="/plays/new" icon="newPlay" title="New Play" />);
    const link = screen.getByRole("link", { name: /New Play/ });
    expect(link.getAttribute("href")).toBe("/plays/new");
    // the icon is rendered as a masked div inside the link
    expect(link.querySelector("div")).toBeTruthy();
  });

  it("renders as a button and fires onClick when no `to`", () => {
    const onClick = vi.fn();
    renderCard(<BigCard title="My Plays" onClick={onClick} />);
    const button = screen.getByRole("button", { name: /My Plays/ });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders as a plain div without icon when neither `to` nor onClick/icon", () => {
    renderCard(<BigCard title="Static" />);
    expect(screen.getByText("Static")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders children as details under the title", () => {
    renderCard(
      <BigCard to="/x" title="With details">
        Some description
      </BigCard>,
    );
    const link = screen.getByRole("link", { name: /With details/ });
    expect(link.textContent).toContain("Some description");
  });
});
