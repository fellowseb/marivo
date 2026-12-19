import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { useNavigateToDefaultPlaySubpath } from "./play-page.component";
import type { PlayContextResult } from "./play.context";

vi.mock("@clerk/react", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, signOut: vi.fn() }),
  useUser: () => ({ user: { username: "tester" } }),
}));
// the module under test imports every play tab: stub them out, only the
// redirect hook is exercised here
vi.mock("../../layouts/header.component", () => ({ HeaderBreadcrumbs: () => null }));
vi.mock("../../layouts/play-page-layout.component", () => ({ default: () => null }));
vi.mock("../../components/dots-loader.component", () => ({ default: () => null }));
vi.mock("../../components/page-not-found.component", () => ({ default: () => null }));
vi.mock("../../components/error-boundary.component", () => ({ default: () => null }));
vi.mock("../../components/title-tab.component", () => ({ TitleTab: () => null }));
vi.mock("../script-edition/script-tab.component", () => ({ default: () => null }));
vi.mock("../lines-memorization/memorize-tab.component", () => ({ default: () => null }));
vi.mock("../play-settings/play-settings-tab.component", () => ({ default: () => null }));
vi.mock("../planning/planning-tab.component", () => ({ default: () => null }));
vi.mock("../blocking/blocking-tab.component", () => ({ default: () => null }));
vi.mock("../staging-notes/staging-notes-tab.component", () => ({ default: () => null }));
vi.mock("../script/script.context.tsx", () => ({ ScriptContextProvider: () => null }));
vi.mock("../script/script-edition.context.tsx", () => ({
  ScriptEditionContextProvider: () => null,
}));
vi.mock("../script/script-undo-redo.context.tsx", () => ({
  ScriptUndoRedoContextProvider: () => null,
}));
vi.mock("../script-edition/script-tab-toolbar.context.tsx", () => ({
  ScriptTabToolbarContextProvider: () => null,
}));
vi.mock("../blocking/blocking-tab-toolbar.context.tsx", () => ({
  BlockingTabToolbarContextProvider: () => null,
}));

const allPermissions = {
  scriptRead: true,
  stagingNotesRead: true,
  blockingRead: true,
  memorizeRead: true,
  planningRead: true,
  settingsRead: true,
};

function fakePlayContext(permissions: Record<string, boolean>): PlayContextResult {
  return { dataOr: () => ({ permissions }) } as unknown as PlayContextResult;
}

function LocationDisplay() {
  const { pathname } = useLocation();
  return <div data-testid="location">{pathname}</div>;
}

function BackButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>back</button>;
}

function location() {
  return screen.getByTestId("location").textContent;
}

describe("useNavigateToDefaultPlaySubpath (issue 325)", () => {
  afterEach(() => cleanup());

  it("replaces the play index URL on redirect, so back returns to the previous page", () => {
    // user was on "/", opened a play: the index URL is an intermediate step
    const ctx = fakePlayContext(allPermissions);
    function IndexRedirect() {
      useNavigateToDefaultPlaySubpath(ctx, { activate: true, fromIndex: true });
      return <LocationDisplay />;
    }
    render(
      <MemoryRouter initialEntries={["/", "/plays/edit/u1"]} initialIndex={1}>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
          <Route path="/plays/edit/:uri" element={<IndexRedirect />} />
          <Route
            path="/plays/edit/:uri/script"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(location()).toBe("/plays/edit/u1/script");
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    // without replace:true, back would land on /plays/edit/u1 and the redirect
    // would bounce forward to /plays/edit/u1/script again (dead back button)
    expect(location()).toBe("/");
  });

  it("replaces a forbidden subpath URL on redirect, so back does not bounce forward", () => {
    const ctx = fakePlayContext({ scriptRead: true });
    function ForbiddenRedirect() {
      useNavigateToDefaultPlaySubpath(ctx, { activate: true, fromIndex: false });
      return <LocationDisplay />;
    }
    render(
      <MemoryRouter initialEntries={["/", "/plays/edit/u1/settings"]} initialIndex={1}>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
          <Route path="/plays/edit/:uri/settings" element={<ForbiddenRedirect />} />
          <Route
            path="/plays/edit/:uri/script"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(location()).toBe("/plays/edit/u1/script");
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(location()).toBe("/");
  });

  it("replaces the play URL with / when no subpath is permitted", () => {
    const ctx = fakePlayContext({});
    function NoPermissionRedirect() {
      useNavigateToDefaultPlaySubpath(ctx, { activate: true, fromIndex: true });
      return <LocationDisplay />;
    }
    render(
      <MemoryRouter initialEntries={["/plays", "/plays/edit/u1"]} initialIndex={1}>
        <Routes>
          <Route
            path="/plays"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
          <Route
            path="/"
            element={
              <>
                <LocationDisplay />
                <BackButton />
              </>
            }
          />
          <Route path="/plays/edit/:uri" element={<NoPermissionRedirect />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(location()).toBe("/");
    fireEvent.click(screen.getByRole("button", { name: "back" }));
    expect(location()).toBe("/plays");
  });
});
