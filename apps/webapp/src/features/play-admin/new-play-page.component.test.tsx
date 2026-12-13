import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { NewPlayPage } from "./new-play-page.component";

vi.mock("./collection-metadata.context", () => ({
  useCollectionMetadataContext: () => ({ count: 54 }),
}));

vi.mock("./ongoing-imports-section.component", () => ({
  OngoingImportsSection: () => <div data-testid="ongoing-imports" />,
}));

function renderNewPlay() {
  return render(
    <MemoryRouter initialEntries={["/plays/new"]}>
      <Routes>
        <Route path="/plays/new" element={<NewPlayPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("NewPlayPage (#316)", () => {
  afterEach(() => cleanup());

  it("shows the 3 creation cases as cards in one row, each with its details", () => {
    renderNewPlay();
    const importCard = screen.getByRole("link", { name: /Import script from an external source/ });
    const collectionCard = screen.getByRole("link", { name: /Pick from a collection of/ });
    const emptyCard = screen.getByRole("link", { name: /Name your play/ });
    // relative links resolve under /plays/new
    expect(importCard.getAttribute("href")).toBe("/plays/new/import");
    expect(collectionCard.getAttribute("href")).toBe("/plays/new/from-collection");
    expect(emptyCard.getAttribute("href")).toBe("/plays/new/empty");
    // all three in the same row container
    const row = importCard.parentElement as HTMLElement;
    expect(row.contains(collectionCard)).toBe(true);
    expect(row.contains(emptyCard)).toBe(true);
    // details inside the cards
    expect(screen.getByText("Supported file formats: PDF, TXT.")).toBeTruthy();
    expect(screen.getByText(/most famous playwrights/i)).toBeTruthy();
    expect(screen.getByText("Ideal for playwrights !")).toBeTruthy();
  });

  it("renders the ongoing imports section below the cards row", () => {
    renderNewPlay();
    const row = screen.getByRole("link", { name: /Import script/ }).parentElement as HTMLElement;
    const ongoing = screen.getByTestId("ongoing-imports");
    // ongoing imports comes after the cards row in document order
    expect(row.compareDocumentPosition(ongoing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
