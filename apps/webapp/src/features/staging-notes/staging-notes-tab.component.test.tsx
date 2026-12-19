import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import StagingNotesTab from "./staging-notes-tab.component";
import { archivedSubtreeIds, buildNotesTree, countDescendants } from "./staging-notes.models";

const PLAY_URI = "play-uri-1";

const pages = [
  {
    id: "p-home",
    playId: 1,
    slug: "home",
    title: "Home",
    icon: "web",
    description: "Usage",
    parentId: null,
    position: 0,
    archived: false,
    relatedEntityType: null,
    relatedEntityId: null,
    lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
    createdDate: new Date("2026-01-01T10:00:00Z"),
  },
  {
    id: "p-characters",
    playId: 1,
    slug: "characters",
    title: "Characters",
    icon: "character",
    description: "",
    parentId: null,
    position: 1,
    archived: false,
    relatedEntityType: null,
    relatedEntityId: null,
    lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
    createdDate: new Date("2026-01-01T10:00:00Z"),
  },
  {
    id: "p-dorante",
    playId: 1,
    slug: "dorante",
    title: "DORANTE",
    icon: "user",
    description: "",
    parentId: "p-characters",
    position: 0,
    archived: false,
    relatedEntityType: "character",
    relatedEntityId: "char-1",
    lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
    createdDate: new Date("2026-01-01T10:00:00Z"),
  },
  {
    id: "p-archived",
    playId: 1,
    slug: "archived",
    title: "Archived",
    icon: "archive",
    description: "",
    parentId: null,
    position: 2,
    archived: true,
    relatedEntityType: null,
    relatedEntityId: null,
    lastModifiedDate: new Date("2026-01-01T10:00:00Z"),
    createdDate: new Date("2026-01-01T10:00:00Z"),
  },
];

const homePage = {
  ...pages[0],
  content: {
    time: 1,
    version: "2.28.2",
    blocks: [{ id: "b1", type: "paragraph", data: { text: "hi" } }],
  },
};

let mockCanAdmin = true;
let getPageHangs = false;
let deleteCalls: string[] = [];
let updateCalls: Record<string, unknown>[] = [];

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    stagingNotes: {
      listPages: {
        queryOptions: () => ({
          queryKey: ["stagingNotes.listPages"],
          queryFn: async () => ({ pages, canAdmin: mockCanAdmin }),
        }),
        queryKey: () => ["stagingNotes.listPages"],
      },
      getPage: {
        queryOptions: (input: { slug: string }) => ({
          queryKey: ["stagingNotes.getPage", input.slug],
          queryFn: () => {
            if (getPageHangs) return new Promise(() => {}); // never resolves
            return Promise.resolve({
              page: {
                ...homePage,
                slug: input.slug,
                title: input.slug === "home" ? "Home" : input.slug,
              },
              canAdmin: mockCanAdmin,
              canWrite: true,
            });
          },
        }),
        queryKey: (input: { slug: string }) => ["stagingNotes.getPage", input.slug],
      },
      savePageContent: { mutationOptions: () => ({ mutationKey: ["savePageContent"] }) },
      createPage: { mutationOptions: () => ({ mutationKey: ["createPage"] }) },
      updatePage: {
        mutationOptions: () => ({
          mutationKey: ["updatePage"],
          mutationFn: async (input: Record<string, unknown>) => {
            updateCalls.push(input);
            return { page: {} };
          },
        }),
      },
      deletePage: {
        mutationOptions: () => ({
          mutationKey: ["deletePage"],
          mutationFn: async (input: { pageId: string }) => {
            deleteCalls.push(input.pageId);
            return { deletedDescendants: 1 };
          },
        }),
      },
    },
  }),
}));

vi.mock("../play-admin/play.context", () => ({
  usePlayContext: () => ({
    dataOr: () => ({ details: { uri: PLAY_URI }, permissions: {} }),
  }),
}));

// Editor.js needs a real browser; mock the editor wrapper
vi.mock("./notes-editor.component", () => ({
  NotesEditor: (props: { readOnly: boolean }) => (
    <div data-testid="notes-editor" data-readonly={String(props.readOnly)} />
  ),
}));

function renderTab(initialPath = `/plays/edit/${PLAY_URI}/staging-notes/home`) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path={`/plays/edit/:uri/staging-notes/*`} element={<StagingNotesTab />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("StagingNotesTab (#320)", () => {
  afterEach(() => {
    cleanup();
    mockCanAdmin = true;
    getPageHangs = false;
    deleteCalls = [];
    updateCalls = [];
  });

  it("renders the menu as nested lists of icon-suffixed links and the current page", async () => {
    renderTab();
    // top-level entries
    expect(await screen.findByRole("link", { name: /Home/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Characters/ })).toBeTruthy();
    // subpage nested under Characters, linking to its slug URL
    const dorante = screen.getByRole("link", { name: /DORANTE/ });
    expect(dorante.getAttribute("href")).toBe(`/plays/edit/${PLAY_URI}/staging-notes/dorante`);
    // current page on the right (title/description live inside the editable content)
    expect(await screen.findByTestId("notes-editor")).toBeTruthy();
  });

  it("admin sees the Archived section (as a section header, not a page link); non-admin does not", async () => {
    mockCanAdmin = true;
    const { unmount } = renderTab();
    expect(await screen.findByText("Archived")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Archived" })).toBeNull();
    unmount();

    mockCanAdmin = false;
    renderTab();
    await screen.findByRole("link", { name: /Home/ });
    expect(screen.queryByText("Archived")).toBeNull();
  });

  it("admin delete asks for confirmation (cascade warning) before calling the API", async () => {
    renderTab();
    await screen.findByRole("link", { name: /Characters/ });
    // link's parent is the menu row (li > div > a + actions)
    const row = screen.getByRole("link", { name: /Characters/ }).parentElement as HTMLElement;
    // the row has archive + delete buttons; the delete one is last
    const buttons = Array.from(row.querySelectorAll("button"));
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText(/subpage/)).toBeTruthy(); // cascade warning shown
    const confirm = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(confirm);
    await waitFor(() => expect(deleteCalls).toEqual(["p-characters"]));
  });

  it("archiving a page moves it under the Archived section", async () => {
    renderTab();
    await screen.findByRole("link", { name: /Characters/ });
    // Archived is a section header, not a page link
    expect(screen.getByText("Archived")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Archived" })).toBeNull();
    // archive "Characters": first button of the row's actions span (the row's
    // first button is the collapse toggle, added in issue 325)
    const row = screen.getByRole("link", { name: /Characters/ }).parentElement as HTMLElement;
    const actions = row.lastElementChild as HTMLElement;
    const buttons = Array.from(actions.querySelectorAll("button"));
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(updateCalls.length).toBe(1));
    expect(updateCalls[0]).toMatchObject({
      pageId: "p-characters",
      archived: true,
      parentId: "p-archived",
      position: 0,
    });
  });

  it("the pages list and the Archived section collapse from the Pages header (issue 325)", async () => {
    renderTab();
    await screen.findByRole("link", { name: /Home/ });
    expect(screen.getByText("Archived")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Collapse the pages list" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    // the entire menu content is hidden: pages list and Archived section
    expect(screen.queryByRole("link", { name: /Home/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Characters/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /DORANTE/ })).toBeNull();
    expect(screen.queryByText("Archived")).toBeNull();
    const expand = screen.getByRole("button", { name: "Expand the pages list" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(expand);
    expect(screen.getByRole("link", { name: /Home/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /DORANTE/ })).toBeTruthy();
    expect(screen.getByText("Archived")).toBeTruthy();
  });

  it("the new-page button opens the create row without collapsing the list (issue 325)", async () => {
    renderTab();
    await screen.findByRole("link", { name: /Home/ });
    fireEvent.click(screen.getByRole("button", { name: "New page" }));
    expect(screen.getByPlaceholderText("New page title…")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Home/ })).toBeTruthy();
  });

  it("index redirects to the home slug", async () => {
    renderTab(`/plays/edit/${PLAY_URI}/staging-notes`);
    expect(await screen.findByTestId("notes-editor")).toBeTruthy();
  });

  it("shows the big dots loader on the white page while the content is loading", async () => {
    getPageHangs = true;
    renderTab();
    // menu loads fine, but the page content never resolves: loader instead of editor
    expect(await screen.findByRole("link", { name: /Home/ })).toBeTruthy();
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-label")).toBeTruthy();
    expect(screen.queryByTestId("notes-editor")).toBeNull();
    getPageHangs = false;
  });
});

describe("notes tree helpers", () => {
  it("buildNotesTree nests by parentId and sorts by position; countDescendants counts the subtree", () => {
    const tree = buildNotesTree(pages);
    expect(tree.map((n) => n.slug)).toEqual(["home", "characters", "archived"]);
    expect(tree[1].children.map((c) => c.slug)).toEqual(["dorante"]);
    expect(countDescendants(pages, "p-characters")).toBe(1);
    expect(countDescendants(pages, "p-home")).toBe(0);
  });

  it("archivedSubtreeIds includes archived pages and their descendants", () => {
    const hidden = archivedSubtreeIds(pages);
    expect(hidden.has("p-archived")).toBe(true);
    expect(hidden.has("p-home")).toBe(false);
    // a non-archived child of an archived page is hidden too
    const withChild = [...pages, { ...pages[0], id: "p-under-archived", parentId: "p-archived" }];
    expect(archivedSubtreeIds(withChild).has("p-under-archived")).toBe(true);
  });
});
