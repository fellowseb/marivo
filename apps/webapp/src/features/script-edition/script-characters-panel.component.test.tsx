import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import ScriptCharactersPanel from "./script-characters-panel.component";

describe("ScriptCharactersPanel (#272)", () => {
  afterEach(() => cleanup());

  it("renders one list item per character without React key warnings", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <ScriptCharactersPanel characters={{ c1: "DORANTE", c2: "CLÉON", c3: "SILVIA" }} />,
    );
    const items = Array.from(container.querySelectorAll("li"));
    expect(items.map((li) => li.textContent)).toEqual(["DORANTE", "CLÉON", "SILVIA"]);
    const keyWarnings = err.mock.calls.filter((args) =>
      args.some((a) => typeof a === "string" && a.includes('unique "key" prop')),
    );
    expect(keyWarnings).toEqual([]);
    err.mockRestore();
  });
});
