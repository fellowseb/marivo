import { describe, expect, it } from "vitest";
import { dashListItemText, normalizeEditableText } from "./notes-shortcuts";

describe("normalizeEditableText", () => {
  it("replaces non-breaking spaces with regular spaces", () => {
    expect(normalizeEditableText("-\u00a0hello\u00a0world")).toBe("- hello world");
  });

  it("leaves other text untouched", () => {
    expect(normalizeEditableText("hello")).toBe("hello");
  });
});

describe("dashListItemText", () => {
  it("converts the bare trigger to an empty item", () => {
    expect(dashListItemText("- ")).toBe("");
  });

  it("converts '- hello' to 'hello'", () => {
    expect(dashListItemText("- hello")).toBe("hello");
  });

  it("handles a non-breaking space after the dash", () => {
    expect(dashListItemText("-\u00a0hello")).toBe("hello");
  });

  it("returns null without the trailing space", () => {
    expect(dashListItemText("-")).toBeNull();
  });

  it("returns null for regular text", () => {
    expect(dashListItemText("hello - world")).toBeNull();
    expect(dashListItemText("")).toBeNull();
  });
});
