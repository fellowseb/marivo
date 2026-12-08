import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { appCors } from "./cors.ts";

function buildApp(origins: string[]) {
  const app = express();
  app.use(appCors(origins));
  app.get("/ping", (_req, res) => {
    res.status(200).json({ pong: true });
  });
  return app;
}

describe("appCors (#282)", () => {
  const origins = ["https://my-prealpha.marivo.app", "http://localhost:5173"];

  it("reflects an allowlisted origin and allows credentials", async () => {
    const res = await request(buildApp(origins))
      .get("/ping")
      .set("Origin", "https://my-prealpha.marivo.app");
    expect(res.headers["access-control-allow-origin"]).toBe("https://my-prealpha.marivo.app");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("sends no CORS headers for a non-allowlisted origin", async () => {
    const res = await request(buildApp(origins))
      .get("/ping")
      .set("Origin", "https://evil.example.com");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    // the request itself is still processed; the browser is what blocks it
    expect(res.status).toBe(200);
  });

  it("answers preflight with the allowlisted origin only", async () => {
    const res = await request(buildApp(origins))
      .options("/ping")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "GET");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const denied = await request(buildApp(origins))
      .options("/ping")
      .set("Origin", "https://evil.example.com")
      .set("Access-Control-Request-Method", "GET");
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
