import { describe, it, expect } from "vitest";
import { slugify, archivedSubtreeIds } from "./staging-notes.models.ts";

describe("slugify (#320)", () => {
  it("lowercases, strips accents and replaces non-alphanumerics with dashes", () => {
    expect(slugify("Sound effects")).toBe("sound-effects");
    expect(slugify("Lumières & effets")).toBe("lumieres-effets");
    expect(slugify("  Dramaturgy 101! ")).toBe("dramaturgy-101");
  });

  it("falls back to 'page' for titles without alphanumerics", () => {
    expect(slugify("!!!")).toBe("page");
    expect(slugify("")).toBe("page");
  });

  it("truncates to 100 chars and strips edge dashes", () => {
    const long = slugify("a".repeat(150));
    expect(long.length).toBeLessThanOrEqual(100);
    expect(slugify("-Hello-")).toBe("hello");
  });
});

describe("archivedSubtreeIds (#320)", () => {
  const pages = [
    { id: "root", parentId: null, archived: false },
    { id: "archived", parentId: null, archived: true },
    { id: "under-archived", parentId: "archived", archived: false },
    { id: "grandchild", parentId: "under-archived", archived: false },
    { id: "normal-child", parentId: "root", archived: false },
  ];

  it("includes archived pages and all their descendants, at any depth", () => {
    const hidden = archivedSubtreeIds(pages);
    expect([...hidden].sort()).toEqual(["archived", "grandchild", "under-archived"]);
  });

  it("returns an empty set when nothing is archived", () => {
    expect(archivedSubtreeIds(pages.map((p) => ({ ...p, archived: false }))).size).toBe(0);
  });
});
