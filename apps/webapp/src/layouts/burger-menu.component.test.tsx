import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import BurgerMenu from "./burger-menu.component";

const signOut = vi.fn().mockResolvedValue(undefined);

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, signOut }),
  useUser: () => ({ user: { username: "tester" } }),
}));

function renderBurger() {
  return render(
    <MemoryRouter>
      <BurgerMenu />
    </MemoryRouter>,
  );
}

describe("BurgerMenu (issue 325)", () => {
  afterEach(() => {
    cleanup();
    signOut.mockClear();
  });

  it("is closed by default and opens with the app-level links", () => {
    renderBurger();
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("menu");
    expect(menu.textContent).toContain("My plays");
    expect(menu.textContent).toContain("New play");
    expect(menu.textContent).toContain("My account");
    expect(menu.textContent).toContain("Sign out");
  });

  it("links point to the right routes", () => {
    renderBurger();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("menuitem", { name: "My plays" }).getAttribute("href")).toBe("/plays");
    expect(screen.getByRole("menuitem", { name: "New play" }).getAttribute("href")).toBe(
      "/plays/new",
    );
    expect(screen.getByRole("menuitem", { name: "My account" }).getAttribute("href")).toBe(
      "/my-account",
    );
  });

  it("closes after clicking a link and signs out from the disconnect action", async () => {
    renderBurger();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "My plays" }));
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(signOut).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
