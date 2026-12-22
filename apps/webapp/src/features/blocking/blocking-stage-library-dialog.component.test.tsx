import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import StageLibraryDialog from "./blocking-stage-library-dialog.component";

const plans = [
  {
    id: 1,
    name: "Proscenium 12x8",
    isGeneric: true,
    layoutType: "proscenium",
    theatreName: null,
    city: null,
    country: null,
    widthMm: 12000,
    heightMm: 8000,
    seatCount: 0,
  },
  {
    id: 2,
    name: "Théâtre du Soleil",
    isGeneric: false,
    layoutType: null,
    theatreName: "Théâtre du Soleil",
    city: "Paris",
    country: "France",
    widthMm: 16000,
    heightMm: 9000,
    seatCount: 1300,
  },
  {
    id: 3,
    name: "Small black box",
    isGeneric: true,
    layoutType: "blackbox",
    theatreName: null,
    city: null,
    country: null,
    widthMm: 6000,
    heightMm: 6000,
    seatCount: 40,
  },
];

const previewState = {
  schemaVersion: 2,
  plan: {
    collectionStagePlanId: 2,
    name: "Théâtre du Soleil",
    dimensionsMm: { width: 16000, height: 9000 },
    floorplan: {
      version: 1,
      walls: [
        {
          id: "w1",
          a: { x: 0, y: 100 },
          b: { x: 16000, y: 100 },
          thickness: 200,
          data: { semantics: { type: "wall" } },
        },
      ],
      areas: [],
      objects: [
        {
          id: "s1",
          kind: "seat",
          label: "Armchair A1",
          xMm: 1000,
          yMm: 8000,
          widthMm: 400,
          heightMm: 400,
          row: "A",
          visualId: "prop-armchair",
        },
      ],
    },
  },
  elements: [],
};

vi.mock("../../trpc", () => ({
  useTRPC: () => ({
    blockingCollection: {
      listStageLibraryPlans: {
        queryOptions: (input: unknown) => ({ queryKey: ["listStageLibraryPlans", input] }),
      },
      getStageLibraryPlan: {
        queryOptions: (input: unknown) => ({ queryKey: ["getStageLibraryPlan", input] }),
      },
    },
  }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...mod,
    useQuery: (opts: { queryKey?: unknown[] }) => {
      const key = opts.queryKey?.[0];
      if (key === "listStageLibraryPlans") return { data: { plans }, isLoading: false };
      if (key === "getStageLibraryPlan") return { data: { state: previewState }, isLoading: false };
      return { data: undefined, isLoading: false };
    },
  };
});

function renderDialog(overrides: Partial<Parameters<typeof StageLibraryDialog>[0]> = {}) {
  const props = {
    currentPlanId: null,
    canWrite: true,
    onClose: vi.fn(),
    onApply: vi.fn(),
    ...overrides,
  };
  render(<StageLibraryDialog {...props} />);
  return props;
}

describe("StageLibraryDialog (#307)", () => {
  afterEach(() => cleanup());

  it("lists the library plans with dims/seats/meta", () => {
    renderDialog();
    expect(screen.getByText("Stage floorplan library")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Proscenium 12x8/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Théâtre du Soleil/ })).toBeTruthy();
    expect(screen.getByText(/16 × 9 m/)).toBeTruthy();
    expect(screen.getByText(/1300 seats/)).toBeTruthy();
    expect(screen.getByText(/Paris — France/)).toBeTruthy();
  });

  it("client-side filters: kind, size, seats, country", () => {
    renderDialog();
    // kind = venues only
    fireEvent.click(screen.getByRole("button", { name: "Kind" }));
    fireEvent.click(screen.getByRole("option", { name: "Real venues" }));
    expect(screen.queryByRole("button", { name: /Proscenium/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Théâtre du Soleil/ })).toBeTruthy();
    // reset kind, filter by size = small
    fireEvent.click(screen.getByRole("button", { name: "Kind" }));
    fireEvent.click(screen.getByRole("option", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: "Stage size" }));
    fireEvent.click(screen.getByRole("option", { name: /Small/ }));
    expect(screen.getByRole("button", { name: /Small black box/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Théâtre du Soleil/ })).toBeNull();
    // seats = 500+
    fireEvent.click(screen.getByRole("button", { name: "Stage size" }));
    fireEvent.click(screen.getByRole("option", { name: "Any size" }));
    fireEvent.click(screen.getByRole("button", { name: "Seats" }));
    fireEvent.click(screen.getByRole("option", { name: "500+ seats" }));
    expect(screen.getByRole("button", { name: /Théâtre du Soleil/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Small black box/ })).toBeNull();
    // country = France
    fireEvent.click(screen.getByRole("button", { name: "Seats" }));
    fireEvent.click(screen.getByRole("option", { name: "Any" }));
    fireEvent.click(screen.getByRole("button", { name: "Country" }));
    fireEvent.click(screen.getByRole("option", { name: "France" }));
    expect(screen.getByRole("button", { name: /Théâtre du Soleil/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Proscenium/ })).toBeNull();
  });

  it("selecting a plan shows its floorplan preview and applies via onApply", () => {
    const props = renderDialog();
    const useBtn = screen.getByRole("button", { name: "Use this floorplan" });
    expect(useBtn.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Théâtre du Soleil/ }));
    expect(useBtn.disabled).toBe(false);
    // preview pane renders the selected plan: stage outline + seat rects, wall lines
    const preview = screen.getByRole("img", { name: "Floorplan preview" });
    expect(preview.querySelectorAll("rect")).toHaveLength(2); // stage outline + seat
    expect(preview.querySelectorAll("line")).toHaveLength(1); // wall
    fireEvent.click(useBtn);
    expect(props.onApply).toHaveBeenCalledWith({ id: 2, state: previewState });
  });

  it("the current plan is marked and cannot be applied; read-only disables Use", () => {
    renderDialog({ currentPlanId: 1 });
    fireEvent.click(screen.getByRole("button", { name: /Proscenium 12x8/ }));
    expect(screen.getByText(/current/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use this floorplan" }).disabled).toBe(true);
    cleanup();
    const ro = renderDialog({ canWrite: false });
    fireEvent.click(screen.getByRole("button", { name: /Small black box/ }));
    expect(screen.getByRole("button", { name: "Use this floorplan" }).disabled).toBe(true);
    expect(ro.onApply).not.toHaveBeenCalled();
  });

  it("cancel calls onClose", () => {
    const props = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(props.onClose).toHaveBeenCalled();
  });

  it("Escape cancels the dialog", () => {
    const props = renderDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalled();
  });

  it("the main 'Use this floorplan' action uses the normal (not discrete) variant", () => {
    renderDialog();
    const useBtn = screen.getByRole("button", { name: "Use this floorplan" });
    expect(useBtn.className).toContain("normal");
    expect(useBtn.className).not.toContain("discrete");
  });
});
