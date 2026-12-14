import { describe, it, expect } from "vitest";
import { slugify } from "./staging-notes.models.ts";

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
