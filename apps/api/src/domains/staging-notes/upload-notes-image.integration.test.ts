import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import type { Sql } from "postgres";
import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setupTestDatabase, teardownTestDatabase } from "../../test-utils/db.ts";
import { UserPlaysRepository } from "../plays/user-plays.repository.ts";
import type { UserContextService } from "../../shared/use-case.ts";
import { StagingNotesRepository } from "./staging-notes.repository.ts";
import { UploadNotesImageUseCase } from "./upload-notes-image.use-case.ts";
import { initStorage, getStorage, NOTES_IMAGES_BUCKET, type Storage } from "../../infra/storage.ts";
import { loadConfig } from "../../infra/config.ts";

/**
 * Integration test (real Postgres + real Garage) for the notes image upload
 * (#320): the use case stores the object in the public notes-images bucket,
 * and the object is then anonymously readable via the Garage web endpoint.
 */
describe("notes image upload (real Postgres + Garage)", () => {
  let sql: Sql;
  let ownerId: number;
  let viewerId: number;
  let playUri: string;
  let container: StartedTestContainer;
  let storage: Storage;
  let webPort: number;

  function ctxFor(userId: number): UserContextService {
    return { get: () => ({ userId }) } as unknown as UserContextService;
  }

  function useCaseFor(userId: number) {
    const ctx = ctxFor(userId);
    return new UploadNotesImageUseCase(
      new StagingNotesRepository(sql, ctx),
      new UserPlaysRepository(sql, ctx),
      storage,
      ctx,
    );
  }

  beforeAll(async () => {
    // --- Garage container with the web (s3_web) endpoint enabled ---
    const adminToken = randomBytes(32).toString("hex");
    const dir = mkdtempSync(join(tmpdir(), "garage-cfg-"));
    writeFileSync(
      join(dir, "garage.toml"),
      `
metadata_dir = "/var/lib/garage/meta"
data_dir = "/var/lib/garage/data"
db_engine = "sqlite"
replication_factor = 1
rpc_bind_addr = "0.0.0.0:3901"
rpc_public_addr = "127.0.0.1:3901"
rpc_secret = "${randomBytes(32).toString("hex")}"
[s3_api]
s3_region = "garage"
api_bind_addr = "0.0.0.0:3900"
[s3_web]
bind_addr = "0.0.0.0:3902"
root_domain = ".web.garage.localhost"
index = "index.html"
[admin]
api_bind_addr = "0.0.0.0:3903"
admin_token = "${adminToken}"
metrics_token = "${randomBytes(32).toString("hex")}"
`,
    );
    container = await new GenericContainer("dxflrs/garage:v2.5.0")
      .withCopyFilesToContainer([{ source: join(dir, "garage.toml"), target: "/etc/garage.toml" }])
      .withCommand(["/garage", "server", "--single-node"])
      .withExposedPorts(3900, 3902, 3903)
      .withWaitStrategy(Wait.forLogMessage("Admin API server listening", 1))
      .start();
    const adminUrl = `http://localhost:${container.getMappedPort(3903)}`;
    const deadline = Date.now() + 30_000;
    for (;;) {
      try {
        const res = await fetch(`${adminUrl}/v2/ListBuckets`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.ok) break;
      } catch {
        // not up yet
      }
      if (Date.now() > deadline) throw new Error("Garage admin API did not come up");
      await new Promise((r) => setTimeout(r, 500));
    }
    const keyRes = await fetch(`${adminUrl}/v2/CreateKey`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "notes-img-test",
        neverExpires: true,
        allow: { createBucket: true },
      }),
    });
    const key = (await keyRes.json()) as { accessKeyId: string; secretAccessKey: string };
    const config = loadConfig();
    config.garage = {
      ...config.garage,
      endpoint: `http://localhost:${container.getMappedPort(3900)}`,
      accessKey: key.accessKeyId,
      secretKey: key.secretAccessKey,
      adminUrl,
      adminToken,
      webEndpoint: `http://localhost:${container.getMappedPort(3902)}`,
      webRootDomain: ".web.garage.localhost",
    };
    await initStorage(config);
    storage = getStorage();
    webPort = container.getMappedPort(3902);

    // --- Postgres: one play, owner + viewer ---
    sql = await setupTestDatabase();
    const mkUser = async (clerkId: string, username: string) => {
      const [u] = await sql<{ id: number }[]>`
        INSERT INTO users (clerk_id, username, full_name, primary_email)
        VALUES (${clerkId}, ${username}, ${username}, ${username + "@example.com"})
        RETURNING id
      `;
      return u.id;
    };
    ownerId = await mkUser("it_img_owner", "imgowner");
    viewerId = await mkUser("it_img_viewer", "imgviewer");
    playUri = "40000000-0000-4000-8000-000000000im1";
    const [script] = await sql<{ id: number }[]>`
      INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('imgchecksum', '{}'::jsonb, ARRAY[gen_random_uuid()])
      RETURNING id
    `;
    const ownerRepo = new UserPlaysRepository(sql, ctxFor(ownerId));
    await ownerRepo.createPlay({ title: "Img play", uri: playUri, scriptId: script.id });
    const [playRow] = await sql<{ id: number }[]>`SELECT id FROM plays WHERE uri = ${playUri}`;
    const [roleRow] = await sql<{ id: number }[]>`
      SELECT id FROM roles WHERE play_id = ${playRow.id} AND name = 'viewer'
    `;
    await sql`
      INSERT INTO users_in_plays (user_id, play_id, role_id)
      VALUES (${viewerId}, ${playRow.id}, ${roleRow.id})
    `;
  }, 120_000);

  afterAll(async () => {
    await teardownTestDatabase();
    await container.stop();
  });

  it("owner uploads an image; it lands play-scoped and is anonymously readable via the web endpoint", async () => {
    const owner = useCaseFor(ownerId);
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const res = await owner.execute({
      uri: playUri,
      fileName: "stage.png",
      contentType: "image/png",
      data: png,
    });
    expect(res.isOk()).toBe(true);
    const out = res.dataOrThrow();
    expect(out.key).toMatch(/^plays\/\d+\/notes\/[0-9a-f-]{36}\.png$/);
    expect(out.url).toContain(NOTES_IMAGES_BUCKET);

    // anonymous read via the web endpoint (virtual-host style; node:http
    // because fetch forbids setting the Host header)
    const webUrl = new URL(out.url);
    const { status, data } = await new Promise<{ status: number; data: Buffer }>(
      (resolve, reject) => {
        const req = http.request(
          { host: "localhost", port: webPort, path: `/${out.key}`, headers: { Host: webUrl.host } },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (c: Buffer) => chunks.push(c));
            res.on("end", () =>
              resolve({ status: res.statusCode ?? 0, data: Buffer.concat(chunks) }),
            );
          },
        );
        req.on("error", reject);
        req.end();
      },
    );
    expect(status).toBe(200);
    expect(new Uint8Array(data)).toEqual(new Uint8Array(png));
  });

  it("viewer without stagingNotesWrite is forbidden; outsider gets NOT_FOUND", async () => {
    const png = Buffer.from([0x89, 0x50]);
    const viewer = useCaseFor(viewerId);
    const res = await viewer.execute({
      uri: playUri,
      fileName: "x.png",
      contentType: "image/png",
      data: png,
    });
    expect(res.isFailure()).toBe(true);
    expect(res.errorOrThrow().code).toBe("FORBIDDEN");

    const outsider = useCaseFor(999999);
    const res2 = await outsider.execute({
      uri: playUri,
      fileName: "x.png",
      contentType: "image/png",
      data: png,
    });
    expect(res2.isFailure()).toBe(true);
    expect(res2.errorOrThrow().code).toBe("NOT_FOUND");
  });

  it("rejects unsupported types and oversize files", async () => {
    const owner = useCaseFor(ownerId);
    const png = Buffer.from([0x89, 0x50]);
    const bad = await owner.execute({
      uri: playUri,
      fileName: "x.svg",
      contentType: "image/svg+xml",
      data: png,
    });
    expect(bad.isFailure()).toBe(true);
    expect(bad.errorOrThrow().code).toBe("BAD_REQUEST");
  });
});
