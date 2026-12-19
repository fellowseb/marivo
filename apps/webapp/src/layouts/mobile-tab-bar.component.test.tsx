import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { Result } from "@marivo/utils";
import MobileTabBar from "./mobile-tab-bar.component";
import type { MenuBarDefinition } from "../components/menubar.component";
import { PlayContext, type PlayContextResult } from "../features/play-admin/play.context";

const base = "/plays/edit/u1";

const definition: MenuBarDefinition = {
  items: [
    { label: "Script", icon: "script", path: `${base}/script`, accessPermission: "scriptRead" },
    {
      label: "Blocking",
      icon: "blocking",
      path: `${base}/blocking`,
      accessPermission: "blockingRead",
    },
    {
      label: "Settings",
      icon: "settings",
      path: `${base}/settings`,
      accessPermission: "settingsRead",
    },
  ],
};

const allPermissions = {
  scriptRead: true,
  blockingRead: true,
  settingsRead: true,
  settingsWrite: true,
};

function okContext(permissions: Record<string, boolean>): PlayContextResult {
  return Result.ok({
    details: { title: "My Play", uri: "u1" },
    permissions,
  }) as unknown as PlayContextResult;
}

let lastPath = "";
function PathProbe() {
  const location = useLocation();
  lastPath = location.pathname;
  return null;
}

function renderBar(
  initialPath: string,
  context: PlayContextResult | null = okContext(allPermissions),
) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <PlayContext.Provider value={context}>
        <PathProbe />
        <Routes>
          <Route path="*" element={<MobileTabBar definition={definition} />} />
        </Routes>
      </PlayContext.Provider>
    </MemoryRouter>,
  );
}

describe("MobileTabBar (issue 325)", () => {
  afterEach(() => cleanup());

  it("shows only the current tab name, menu closed by default", () => {
    renderBar(`${base}/blocking`);
    expect(screen.getByText("Blocking")).toBeTruthy();
    expect(screen.queryByRole("menu")).toBeNull();
    // other tab labels are not visible until the dots menu opens
    expect(screen.queryByText("Script")).toBeNull();
  });

  it("opens the menu when clicking the current tab label too (whole row is the trigger)", () => {
    renderBar(`${base}/blocking`);
    fireEvent.click(screen.getByText("Blocking"));
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("opens the three-dots menu listing all subpages and navigates on click", () => {
    renderBar(`${base}/blocking`);
    fireEvent.click(screen.getByRole("button", { name: "Switch page" }));
    const menu = screen.getByRole("menu");
    expect(menu.textContent).toContain("Script");
    expect(menu.textContent).toContain("Blocking");
    expect(menu.textContent).toContain("Settings");
    fireEvent.click(screen.getByRole("menuitem", { name: /script/i }));
    expect(lastPath).toBe(`${base}/script`);
    // menu closes after navigation
    expect(screen.queryByRole("menu")).toBeNull();
    // the current tab label follows the navigation
    expect(screen.getByText("Script")).toBeTruthy();
  });

  it("hides items the user has no permission for", () => {
    renderBar(`${base}/blocking`, okContext({ ...allPermissions, settingsRead: false }));
    fireEvent.click(screen.getByRole("button", { name: "Switch page" }));
    const menu = screen.getByRole("menu");
    expect(menu.textContent).toContain("Script");
    expect(menu.textContent).not.toContain("Settings");
  });

  it("closes the menu on outside blur", () => {
    renderBar(`${base}/blocking`);
    const button = screen.getByRole("button", { name: "Switch page" });
    fireEvent.click(button);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.blur(button, { relatedTarget: document.body });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
