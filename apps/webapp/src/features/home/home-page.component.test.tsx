import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import HomePage from "./home-page.component";

const plays = [
  {
    uri: "10000000-0000-4000-8000-000000000001",
    title: "Old play",
    createdDate: new Date("2026-01-01T10:00:00Z"),
    isOwner: true,
  },
  {
    uri: "10000000-0000-4000-8000-000000000002",
    title: "Recent A",
    createdDate: new Date("2026-01-02T10:00:00Z"),
    lastModifiedDate: new Date("2026-02-01T10:00:00Z"),
    isOwner: true,
  },
  {
    uri: "10000000-0000-4000-8000-000000000003",
    title: "Recent B",
    createdDate: new Date("2026-01-03T10:00:00Z"),
    lastModifiedDate: new Date("2026-03-01T10:00:00Z"),
    isOwner: false,
    ownerUsername: "seb",
  },
  {
    uri: "10000000-0000-4000-8000-000000000004",
    title: "Recent C",
    createdDate: new Date("2026-01-04T10:00:00Z"),
    lastModifiedDate: new Date("2026-04-01T10:00:00Z"),
    isOwner: true,
  },
];

let mockPlays: typeof plays = plays;

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    plays: {
      list: {
        queryOptions: () => ({
          queryKey: ["plays.list"],
          queryFn: async () => ({ plays: mockPlays, invites: [] }),
        }),
      },
    },
  }),
}));

function renderHome() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/"]}>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("HomePage (#316)", () => {
  afterEach(() => {
    cleanup();
    mockPlays = plays;
  });

  it("shows the big logo and the New Play / My Plays cards linking to their pages", () => {
    renderHome();
    const logo = screen.getByRole("img", { name: "Marivo" });
    expect(logo.getAttribute("src")).toContain("marivo-app-logo-full-transparent.webp");
    expect(Number(logo.getAttribute("width"))).toBeGreaterThan(250);
    const newPlayCard = screen.getByRole("link", { name: /New Play/ });
    const myPlaysCard = screen.getByRole("link", { name: /My Plays/ });
    expect(newPlayCard.getAttribute("href")).toBe("/plays/new");
    expect(myPlaysCard.getAttribute("href")).toBe("/plays");
    // same card class => same size
    expect(newPlayCard.className).toBe(myPlaysCard.className);
  });

  it("lists the 3 most recently modified plays as quick links, newest first", async () => {
    renderHome();
    await screen.findByText("Recent C");
    const section = screen.getByText("Recent plays");
    const list = section.parentElement?.querySelector("ul") as HTMLElement;
    const items = within(list).getAllByRole("link");
    expect(items.map((el) => el.textContent)).toEqual([
      expect.stringContaining("Recent C"),
      expect.stringContaining("Recent B"),
      expect.stringContaining("Recent A"),
    ]);
    expect(items[0].getAttribute("href")).toBe("/plays/edit/10000000-0000-4000-8000-000000000004");
    expect(items[1].getAttribute("href")).toBe("/plays/edit/10000000-0000-4000-8000-000000000003");
    expect(items[2].getAttribute("href")).toBe("/plays/edit/10000000-0000-4000-8000-000000000002");
    // "Old play" (no lastModifiedDate, oldest createdDate) is not in the top 3
    expect(screen.queryByText("Old play")).toBeNull();
  });

  it("falls back to createdDate when lastModifiedDate is missing and shows an empty state without plays", async () => {
    mockPlays = [
      {
        uri: "10000000-0000-4000-8000-000000000009",
        title: "Only created",
        createdDate: new Date("2026-05-01T10:00:00Z"),
        isOwner: true,
      },
    ];
    renderHome();
    expect(await screen.findByText("Only created")).toBeTruthy();

    mockPlays = [];
    cleanup();
    renderHome();
    expect(await screen.findByText(/No plays yet/)).toBeTruthy();
  });
});
