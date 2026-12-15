import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";
import PlanningTab from "./planning-tab.component";
import type { PlanningMeeting } from "./planning-events.lib";

const PLAY_URI = "play-uri-1";

const meeting: PlanningMeeting = {
  id: "10000000-0000-4000-8000-000000000001",
  playId: 1,
  title: "First rehearsal",
  type: "rehearsal",
  startTs: new Date("2026-12-20T18:00:00Z"),
  endTs: new Date("2026-12-20T20:00:00Z"),
  location: "Main stage",
  description: "",
  rrule: null,
  scriptLineId: null,
  createdBy: 1,
  lastModifiedDate: new Date(0),
  createdDate: new Date(0),
  participants: [
    {
      meetingId: "10000000-0000-4000-8000-000000000001",
      userId: 2,
      username: "actor",
      status: "invited",
    },
  ],
};

const participants = [
  { userId: 1, username: "owner", fullName: "Owner", role: "owner" },
  { userId: 2, username: "actor", fullName: "Actor", role: "editor" },
];

// dates relative to the real clock so upcoming/past split is stable
const futureMeeting: PlanningMeeting = {
  ...meeting,
  id: "10000000-0000-4000-8000-00000000f1f1",
  title: "Future sync",
  startTs: new Date(Date.now() + 7 * 86400000),
  endTs: new Date(Date.now() + 7 * 86400000 + 3600000),
};
const pastMeeting: PlanningMeeting = {
  ...meeting,
  id: "10000000-0000-4000-8000-00000000pa57",
  title: "Past retro",
  startTs: new Date(Date.now() - 7 * 86400000),
  endTs: new Date(Date.now() - 7 * 86400000 + 3600000),
};

let canWrite = true;
let meetings: PlanningMeeting[] = [meeting];
const createCalls: unknown[] = [];
const deleteCalls: string[] = [];

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    planning: {
      listMeetings: {
        queryOptions: () => ({
          queryKey: ["planning.listMeetings"],
          queryFn: async () => ({ meetings, canWrite }),
        }),
        queryKey: () => ["planning.listMeetings"],
      },
      listParticipants: {
        queryOptions: () => ({
          queryKey: ["planning.listParticipants"],
          queryFn: async () => ({ participants }),
        }),
        queryKey: () => ["planning.listParticipants"],
      },
      createMeeting: {
        mutationOptions: (opts?: { onSuccess?: () => void }) => ({
          mutationKey: ["planning.createMeeting"],
          mutationFn: async (input: unknown) => {
            createCalls.push(input);
            return { meeting: {} };
          },
          onSuccess: opts?.onSuccess,
        }),
      },
      updateMeeting: {
        mutationOptions: () => ({
          mutationKey: ["planning.updateMeeting"],
          mutationFn: async () => ({ meeting: {} }),
        }),
      },
      deleteMeeting: {
        mutationOptions: (opts?: { onSuccess?: () => void }) => ({
          mutationKey: ["planning.deleteMeeting"],
          mutationFn: async (input: { id: string }) => {
            deleteCalls.push(input.id);
            return { deletedId: input.id };
          },
          onSuccess: opts?.onSuccess,
        }),
      },
    },
  }),
}));

// react-big-calendar needs layout APIs jsdom lacks: stub it with a plain list
vi.mock("react-big-calendar", () => ({
  Calendar: (props: { events: { key: string; title: string }[] }) => (
    <div data-testid="calendar">
      {props.events.map((e) => (
        <div key={e.key} data-testid="cal-event">
          {e.title}
        </div>
      ))}
    </div>
  ),
  dateFnsLocalizer: () => ({}),
}));

function renderTab() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/plays/edit/${PLAY_URI}/planning`]}>
        <Routes>
          <Route path="/plays/edit/:uri/planning" element={<PlanningTab />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PlanningTab (#322)", () => {
  afterEach(() => {
    cleanup();
    canWrite = true;
    meetings = [meeting];
    createCalls.length = 0;
    deleteCalls.length = 0;
  });

  it("renders the meetings as calendar events", async () => {
    renderTab();
    expect((await screen.findByTestId("cal-event")).textContent).toBe("First rehearsal");
    // no page title above the calendar anymore; the actions live in the side panel
    expect(screen.queryByRole("heading", { name: "Planning" })).toBeNull();
    expect(screen.getByText("New meeting")).toBeTruthy();
    expect(screen.getByText("Export ICS")).toBeTruthy();
  });

  it("writer sees 'New meeting'; submitting the dialog creates a meeting", async () => {
    renderTab();
    const btn = await screen.findByText("New meeting");
    fireEvent.click(btn);
    const titleInput = await screen.findByTestId("meeting-title");
    fireEvent.change(titleInput, { target: { value: "Tech rehearsal" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(createCalls).toHaveLength(1));
    expect(createCalls[0]).toMatchObject({
      uri: PLAY_URI,
      title: "Tech rehearsal",
      type: "meeting",
      participants: [],
    });
  });

  it("ESC closes the meeting dialog", async () => {
    renderTab();
    fireEvent.click(await screen.findByText("New meeting"));
    expect(await screen.findByTestId("meeting-title")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("meeting-title")).toBeNull());
  });

  it("viewer (canWrite=false) gets no 'New meeting' button but sees events", async () => {
    canWrite = false;
    renderTab();
    expect((await screen.findByTestId("cal-event")).textContent).toBe("First rehearsal");
    expect(screen.queryByText("New meeting")).toBeNull();
  });

  it("side panel splits meetings into upcoming and past tabs around now", async () => {
    meetings = [pastMeeting, futureMeeting];
    renderTab();
    const upcomingList = await screen.findByTestId("upcoming-list");
    expect(within(upcomingList).getByText("Future sync")).toBeTruthy();
    expect(within(upcomingList).queryByText("Past retro")).toBeNull();
    expect(screen.queryByTestId("past-list")).toBeNull();
    fireEvent.click(screen.getByText("Past"));
    const pastList = await screen.findByTestId("past-list");
    expect(within(pastList).getByText("Past retro")).toBeTruthy();
    expect(within(pastList).queryByText("Future sync")).toBeNull();
  });

  it("clicking a side-panel item opens the edit dialog for that meeting", async () => {
    meetings = [futureMeeting];
    renderTab();
    const upcomingList = await screen.findByTestId("upcoming-list");
    fireEvent.click(within(upcomingList).getByText("Future sync"));
    const titleInput = (await screen.findByTestId("meeting-title")) as HTMLInputElement;
    expect(titleInput.value).toBe("Future sync");
  });

  it("event cards show RSVP response counts (accepted/declined/no response)", async () => {
    meetings = [
      {
        ...futureMeeting,
        participants: [
          { meetingId: futureMeeting.id, userId: 2, username: "a", status: "accepted" },
          { meetingId: futureMeeting.id, userId: 3, username: "b", status: "declined" },
          { meetingId: futureMeeting.id, userId: 4, username: "c", status: "invited" },
          { meetingId: futureMeeting.id, userId: 5, username: "d", status: "optional" },
        ],
      } as PlanningMeeting,
    ];
    renderTab();
    const upcomingList = await screen.findByTestId("upcoming-list");
    const responses = within(upcomingList).getByTestId("side-responses");
    expect(responses.getAttribute("title")).toBe("1 accepted, 1 declined, 2 no response");
  });

  it("'+N more' button at the end of the list loads the next batch", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...futureMeeting,
      id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      title: `Future ${String(i).padStart(2, "0")}`,
      startTs: new Date(Date.now() + (i + 1) * 86400000),
      endTs: new Date(Date.now() + (i + 1) * 86400000 + 3600000),
    })) as PlanningMeeting[];
    meetings = many;
    renderTab();
    const upcomingList = await screen.findByTestId("upcoming-list");
    expect(within(upcomingList).getAllByRole("listitem")).toHaveLength(6);
    const moreBtn = screen.getByTestId("upcoming-more");
    expect(moreBtn.textContent).toBe("+6 more");
    fireEvent.click(moreBtn);
    expect(within(upcomingList).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.queryByTestId("upcoming-more")).toBeNull();
  });

  it("ICS export builds an .ics download from the meetings", async () => {
    const urls: string[] = [];
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => {
        urls.push("blob:mock");
        return "blob:mock";
      }),
      revokeObjectURL: vi.fn(),
    });
    const clicks: string[] = [];
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      clicks.push((this as HTMLAnchorElement).download);
    };
    try {
      renderTab();
      fireEvent.click(await screen.findByText("Export ICS"));
      expect(clicks).toEqual(["planning.ics"]);
      expect(urls).toEqual(["blob:mock"]);
    } finally {
      HTMLAnchorElement.prototype.click = origClick;
      vi.unstubAllGlobals();
    }
  });
});
