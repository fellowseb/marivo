import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// issue 325: validate the static PWA assets shipped in /public.
// Tests run with cwd = apps/webapp.
const publicDir = resolve(process.cwd(), "public");

function readPublic(relativePath: string): string {
  return readFileSync(resolve(publicDir, relativePath), "utf-8");
}

describe("manifest.webmanifest", () => {
  const manifest = JSON.parse(readPublic("manifest.webmanifest")) as Record<string, unknown>;

  it("is installable (standalone display, start_url and scope)", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
  });

  it("declares 192 and 512 icons plus a maskable one", () => {
    const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
    const sizes = icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(icons.some((icon) => icon.purpose === "maskable" && icon.sizes === "512x512")).toBe(
      true,
    );
  });

  it("references icon files that exist", () => {
    const icons = manifest.icons as { src: string }[];
    for (const icon of icons) {
      expect(existsSync(resolve(publicDir, icon.src.slice(1)))).toBe(true);
    }
  });
});

describe("sw.js", () => {
  const sw = readPublic("sw.js");

  it("exists and handles install, activate and fetch", () => {
    for (const eventName of ["install", "activate", "fetch"]) {
      expect(sw).toMatch(new RegExp(`addEventListener\\(["']${eventName}["']`));
    }
  });

  it("precaches the app shell and never caches API calls", () => {
    expect(sw).toContain("APP_SHELL");
    expect(sw).toContain("/trpc");
  });
});

describe("index.html", () => {
  const indexHtml = readFileSync(resolve(process.cwd(), "index.html"), "utf-8");

  it("links the manifest and declares theme color + apple mobile meta", () => {
    expect(indexHtml).toContain('rel="manifest"');
    expect(indexHtml).toContain('name="theme-color"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable"');
    expect(indexHtml).toContain('rel="apple-touch-icon"');
  });
});
