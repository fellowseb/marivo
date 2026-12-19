import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("shows the 3 creation cases as short-labeled cards in one row, details outside the cards", () => {
    renderNewPlay();
    const importCard = screen.getByRole("link", { name: "Import a script" });
    const collectionCard = screen.getByRole("link", { name: "Public domain collection" });
    const emptyCard = screen.getByRole("link", { name: "Empty script" });
    // relative links resolve under /plays/new
    expect(importCard.getAttribute("href")).toBe("/plays/new/import");
    expect(collectionCard.getAttribute("href")).toBe("/plays/new/from-collection");
    expect(emptyCard.getAttribute("href")).toBe("/plays/new/empty");
    // all three cards in the same row container (card > column > row)
    const row = importCard.parentElement?.parentElement as HTMLElement;
    expect(row.contains(collectionCard)).toBe(true);
    expect(row.contains(emptyCard)).toBe(true);
    // details are outside the cards, as plain text below them
    expect(importCard.textContent).not.toContain("Supported file formats");
    expect(screen.getByText("Supported file formats: PDF, TXT.")).toBeTruthy();
    expect(screen.getByText(/most famous playwrights/i)).toBeTruthy();
    expect(screen.getByText("Ideal for playwrights !")).toBeTruthy();
  });

  it("opens a card's description in a dialog from its ? button (issue 325)", () => {
    renderNewPlay();
    expect(screen.queryByRole("dialog")).toBeNull();
    const helpButtons = screen.getAllByRole("button", { name: "About this option" });
    expect(helpButtons).toHaveLength(3);

    fireEvent.click(helpButtons[0]);
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Import a script");
    expect(dialog.textContent).toContain("Supported file formats: PDF, TXT.");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // the collection card's dialog carries its rich tooltip content
    fireEvent.click(helpButtons[1]);
    expect(screen.getByRole("dialog").textContent).toContain("most famous playwrights");
  });

  it("renders the ongoing imports section below the cards row", () => {
    renderNewPlay();
    const row = screen.getByRole("link", { name: "Import a script" }).parentElement
      ?.parentElement as HTMLElement;
    const ongoing = screen.getByTestId("ongoing-imports");
    // ongoing imports comes after the cards row in document order
    expect(row.compareDocumentPosition(ongoing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
