import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { OngoingImportsSection } from "./ongoing-imports-section.component";

const PROCESSING_ID = "10000000-0000-4000-8000-0000000000p1";
const REVIEWING_ID = "10000000-0000-4000-8000-0000000000r2";
const ERROR_ID = "10000000-0000-4000-8000-0000000000e3";

let capturedQueryOpts: Record<string, unknown> | null = null;
let prefetchCalls: { uri: string; from: string }[] = [];
let prefetchGate: Promise<void> | null = null;
const deleteMock = vi.fn().mockResolvedValue({});
const retryMock = vi.fn().mockResolvedValue({});
const mockMetadata: { role?: unknown } = {};

vi.mock("@clerk/react", () => ({
  useUser: () => ({ user: { publicMetadata: mockMetadata } }),
}));
let invalidateCalls: unknown[] = [];
let listValue: unknown[] = [
  {
    id: PROCESSING_ID,
    createdAt: new Date("2026-11-06T10:00:00Z"),
    status: "processing_files",
    error: null,
    progress: 42,
    title: null,
  },
  {
    id: REVIEWING_ID,
    createdAt: new Date("2026-11-06T11:00:00Z"),
    status: "reviewing",
    error: null,
    progress: 100,
    title: "A very long imported script title that should be truncated with an ellipsis",
  },
];

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    plays: {
      allScriptImports: {
        queryOptions: () => {
          capturedQueryOpts = {
            queryKey: ["allScriptImports"],
            queryFn: async () => listValue,
          };
          return capturedQueryOpts;
        },
        queryKey: () => ["allScriptImports"],
      },
      deleteScriptImport: {
        mutationOptions: (opts?: { onSuccess?: () => void }) => ({
          mutationKey: ["deleteScriptImport"],
          mutationFn: async (input: { importId: string }) => {
            deleteMock(input);
            opts?.onSuccess?.();
            return {};
          },
        }),
      },
      retryScriptImport: {
        mutationOptions: (opts?: { onSuccess?: () => void }) => ({
          mutationKey: ["retryScriptImport"],
          mutationFn: async (input: { importId: string }) => {
            retryMock(input);
            opts?.onSuccess?.();
            return {};
          },
        }),
      },
    },
    script: {
      latestChanges: {
        queryOptions: (input: unknown) => ({
          queryKey: ["latestChanges", input],
          queryFn: async () => ({ lastModifiedDate: new Date(0) }),
        }),
      },
    },
  }),
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderSection() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(queryClient, "prefetchQuery").mockImplementation((opts: unknown) => {
    const input = (opts as { queryKey: [string, { uri: string; from: string }] }).queryKey[1];
    prefetchCalls.push({ uri: input.uri, from: input.from });
    return prefetchGate ?? Promise.resolve();
  });
  vi.spyOn(queryClient, "invalidateQueries").mockImplementation((args: unknown) => {
    invalidateCalls.push(args);
    return Promise.resolve();
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/plays/new/import"]}>
        <OngoingImportsSection />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("OngoingImportsSection", () => {
  beforeEach(() => {
    prefetchCalls = [];
    prefetchGate = null;
    invalidateCalls = [];
    capturedQueryOpts = null;
    deleteMock.mockClear();
    retryMock.mockClear();
    mockMetadata.role = undefined;
    listValue = [
      {
        id: PROCESSING_ID,
        createdAt: new Date("2026-11-06T10:00:00Z"),
        status: "processing_files",
        error: null,
        progress: 42,
        title: null,
      },
      {
        id: REVIEWING_ID,
        createdAt: new Date("2026-11-06T11:00:00Z"),
        status: "reviewing",
        error: null,
        progress: 100,
        title: "A very long imported script title that should be truncated with an ellipsis",
      },
    ];
  });
  afterEach(() => cleanup());

  it("renders ongoing imports with their start date and status, and polls every 5s", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(2\)/ }));
    expect(await screen.findByText("Processing files · 42%")).toBeTruthy();
    expect(screen.getByText("Reviewing")).toBeTruthy();
    expect(screen.getByText(new Date("2026-11-06T10:00:00Z").toLocaleString("en"))).toBeTruthy();
    expect(capturedQueryOpts?.refetchInterval).toBe(5000);
    // no stale values on mount: immediate refetch despite the app-wide 60s staleTime
    expect(capturedQueryOpts?.staleTime).toBe(0);
    expect(capturedQueryOpts?.refetchOnMount).toBe("always");
  });

  it("shows the imported script title in parens for reviewing imports (ellipsis css)", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(2\)/ }));
    const title = await screen.findByText(
      /\(A very long imported script title that should be truncated with an ellipsis\)/,
    );
    expect(title).toBeTruthy();
    expect(title.className).toContain("itemTitle");
    // not shown for non-reviewing imports: only one title element
    expect(screen.getAllByText(/^\(.*\)$/).length).toBe(1);
  });

  it("shows the error message for failed imports", async () => {
    listValue = [
      {
        id: ERROR_ID,
        createdAt: new Date("2026-11-06T12:00:00Z"),
        status: "error",
        error: "Processing timed out after 600s",
        progress: 100,
        title: null,
      },
    ];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(1\)/ }));
    expect(await screen.findByText("Error")).toBeTruthy();
    expect(screen.getByText("Processing timed out after 600s")).toBeTruthy();
  });

  it("shows a Retry button for admins on failed imports and calls the mutation", async () => {
    mockMetadata.role = "admin";
    listValue = [
      {
        id: ERROR_ID,
        createdAt: new Date("2026-11-06T12:00:00Z"),
        status: "error",
        error: "Processing timed out after 600s",
        progress: 100,
        title: null,
      },
    ];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(1\)/ }));
    const retryBtn = await screen.findByRole("button", { name: "Retry" });
    fireEvent.click(retryBtn);
    await waitFor(() => expect(retryMock).toHaveBeenCalledWith({ importId: ERROR_ID }));
    await waitFor(() => expect(invalidateCalls.length).toBeGreaterThan(0));
  });

  it("hides the Retry button for non-admins on failed imports", async () => {
    mockMetadata.role = undefined; // regular user
    listValue = [
      {
        id: ERROR_ID,
        createdAt: new Date("2026-11-06T12:00:00Z"),
        status: "error",
        error: "boom",
        progress: 100,
        title: null,
      },
    ];
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(1\)/ }));
    await screen.findByText("boom");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    // delete is still available
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("renders nothing when there are no ongoing imports", async () => {
    listValue = [];
    renderSection();
    await waitFor(() => expect(capturedQueryOpts).toBeTruthy());
    expect(screen.queryByRole("button", { name: /Ongoing imports/ })).toBeNull();
  });

  it("disables Resume with a waiting icon while processing, enables it when reviewing", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(2\)/ }));
    const resumeButtons = await screen.findAllByRole("button", { name: "Resume" });
    expect(resumeButtons).toHaveLength(2);
    expect((resumeButtons[0] as HTMLButtonElement).disabled).toBe(true);
    expect((resumeButtons[1] as HTMLButtonElement).disabled).toBe(false);
  });

  it("on Resume click: disables the button, prefetches the script, then navigates", async () => {
    let releasePrefetch!: () => void;
    prefetchGate = new Promise<void>((resolve) => {
      releasePrefetch = resolve;
    });
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(2\)/ }));
    const resumeButtons = await screen.findAllByRole("button", { name: "Resume" });
    const reviewingResume = resumeButtons[1] as HTMLButtonElement;

    fireEvent.click(reviewingResume);

    expect(reviewingResume.disabled).toBe(true);
    expect(prefetchCalls).toEqual([{ uri: REVIEWING_ID, from: "import" }]);
    expect(screen.getByTestId("location").textContent).toBe("/plays/new/import");

    releasePrefetch();
    await waitFor(() =>
      expect(screen.getByTestId("location").textContent).toBe(
        `/plays/new/import?resume=${REVIEWING_ID}`,
      ),
    );
  });

  it("on Delete: calls deleteScriptImport and invalidates the list", async () => {
    renderSection();
    fireEvent.click(await screen.findByRole("button", { name: /Ongoing imports \(2\)/ }));
    const deleteButtons = await screen.findAllByRole("button", { name: "Delete" });
    fireEvent.click(deleteButtons[0]);
    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith({ importId: PROCESSING_ID }));
    await waitFor(() => expect(invalidateCalls.length).toBeGreaterThan(0));
  });
});
