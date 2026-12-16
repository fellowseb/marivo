import { describe, it, expect, vi, afterEach } from "vitest";
import { CreateBucketCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { IMPORTS_BUCKET, initStorage, Storage } from "./storage.ts";
import { loadConfig } from "./config.ts";

function makeConfig(overrides: Record<string, string> = {}) {
  return loadConfig({ env: overrides, nodeEnv: "test" });
}

function fakeS3Client(headBucketError?: unknown) {
  const send = vi.fn().mockImplementation((cmd: unknown) => {
    if (cmd instanceof HeadBucketCommand) {
      if (headBucketError) return Promise.reject(headBucketError);
      return Promise.resolve({});
    }
    return Promise.resolve({});
  });
  return { client: { send } as unknown as S3Client, send };
}

const notFound = () =>
  Object.assign(new Error("nf"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });

function stubAdminApi() {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      if (url.endsWith("/v2/CreateKey")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ accessKeyId: "GKnew", secretAccessKey: "sekret" }),
          text: async () => "",
        };
      }
      if (url.includes("/v2/ListBuckets")) {
        return { ok: true, status: 200, json: async () => [], text: async () => "" };
      }
      if (url.includes("/v2/GetBucketInfo")) {
        // echo the queried alias as present + website access already on
        const alias = new URL(url).searchParams.get("globalAlias") ?? "marivo-notes-images";
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: "bid-1", globalAliases: [alias], websiteAccess: true }),
          text: async () => "",
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
    }),
  );
  return calls;
}

describe("initStorage first-boot provisioning", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a key via the admin API when access keys are empty, then creates the bucket over S3", async () => {
    const calls = stubAdminApi();
    const { client, send } = fakeS3Client(notFound());

    const config = makeConfig({
      GARAGE_ENDPOINT: "http://garage.test:3900",
      GARAGE_ADMIN_URL: "http://garage.test:3903",
      GARAGE_ADMIN_TOKEN: "tok",
      // no GARAGE_ACCESS_KEY / GARAGE_SECRET_KEY
    });
    await initStorage(config, client);

    // The key is provisioned via the admin API
    const urls = calls.map((c) => c.url);
    expect(urls).toContain("http://garage.test:3903/v2/CreateKey");
    // no key-granting calls: the provisioned key created the buckets itself
    expect(urls.some((u) => u.includes("AllowBucketKey"))).toBe(false);
    // all three buckets (imports + notes images + tts cache) are created over S3
    expect(send).toHaveBeenCalledTimes(6);
    expect(send.mock.calls[0]?.[0]).toBeInstanceOf(HeadBucketCommand);
    expect(send.mock.calls[1]?.[0]).toBeInstanceOf(CreateBucketCommand);
    expect(send.mock.calls[2]?.[0]).toBeInstanceOf(HeadBucketCommand);
    expect(send.mock.calls[3]?.[0]).toBeInstanceOf(CreateBucketCommand);
    expect(send.mock.calls[4]?.[0]).toBeInstanceOf(HeadBucketCommand);
    expect(send.mock.calls[5]?.[0]).toBeInstanceOf(CreateBucketCommand);
    // the notes-images bucket is checked for its global alias / web access
    expect(urls.some((u) => u.includes("ListBuckets"))).toBe(true);
    expect(urls.some((u) => u.includes("GetBucketInfo?globalAlias=marivo-notes-images"))).toBe(
      true,
    );
  });

  it("does not provision keys/buckets when access keys are configured and the buckets exist", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/v2/GetBucketInfo")) {
        const alias = new URL(url).searchParams.get("globalAlias") ?? "marivo-notes-images";
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: "bid-1", globalAliases: [alias], websiteAccess: true }),
          text: async () => "",
        };
      }
      return { ok: true, status: 200, json: async () => [], text: async () => "" };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { client } = fakeS3Client();

    const config = makeConfig({
      GARAGE_ACCESS_KEY: "GKexisting",
      GARAGE_SECRET_KEY: "sekret",
      GARAGE_ADMIN_TOKEN: "tok",
    });
    await initStorage(config, client);
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    // no key creation, no bucket creation, no key granting
    expect(urls.some((u) => u.includes("CreateKey"))).toBe(false);
    expect(urls.some((u) => u.includes("AllowBucketKey"))).toBe(false);
    expect(urls.some((u) => u.includes("AddBucketAlias"))).toBe(false);
    expect(urls.some((u) => u.includes("UpdateBucket"))).toBe(false);
  });

  it("throws a typed error when no keys and no admin token are configured", async () => {
    const config = makeConfig({});
    await expect(initStorage(config)).rejects.toThrow(/GARAGE_ADMIN_TOKEN/);
  });
});

describe("Storage.downloadBytes", () => {
  it("returns the object bytes from GetObjectCommand (#326)", async () => {
    const payload = new Uint8Array([1, 2, 3, 255]);
    const send = vi.fn().mockResolvedValue({
      Body: { transformToByteArray: async () => payload },
    });
    const storage = new Storage({
      endpoint: "http://x",
      accessKeyId: "GK",
      secretAccessKey: "s",
      webEndpoint: "http://x:3902",
      webRootDomain: ".web.garage.localhost",
      client: { send } as unknown as S3Client,
    });
    const bytes = await storage.downloadBytes("marivo-tts-cache", "plays/1/lines/l.mp3");
    expect(Buffer.isBuffer(bytes)).toBe(true);
    expect([...bytes]).toEqual([1, 2, 3, 255]);
  });

  it("throws when the response has no body", async () => {
    const send = vi.fn().mockResolvedValue({ Body: undefined });
    const storage = new Storage({
      endpoint: "http://x",
      accessKeyId: "GK",
      secretAccessKey: "s",
      webEndpoint: "http://x:3902",
      webRootDomain: ".web.garage.localhost",
      client: { send } as unknown as S3Client,
    });
    await expect(storage.downloadBytes("b", "k")).rejects.toThrow("no body");
  });
});

describe("Storage.ensureBucket", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rethrows non-404/403 errors without creating", async () => {
    const { client, send } = fakeS3Client(
      Object.assign(new Error("boom"), { $metadata: { httpStatusCode: 500 } }),
    );
    const storage = new Storage({
      endpoint: "http://x",
      accessKeyId: "GK",
      secretAccessKey: "s",
      webEndpoint: "http://x:3902",
      webRootDomain: ".web.garage.localhost",
      client,
    });
    await expect(storage.ensureBucket(IMPORTS_BUCKET)).rejects.toThrow("boom");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("grants access via the admin API on 403 (existing bucket, new key)", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        calls.push(url);
        if (url.includes("GetBucketInfo")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: "bid-9" }),
            text: async () => "",
          };
        }
        return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
      }),
    );
    const { client } = fakeS3Client(
      Object.assign(new Error("forbidden"), {
        name: "Forbidden",
        $metadata: { httpStatusCode: 403 },
      }),
    );
    const storage = new Storage({
      endpoint: "http://x",
      accessKeyId: "GKnew",
      secretAccessKey: "s",
      webEndpoint: "http://x:3902",
      webRootDomain: ".web.garage.localhost",
      client,
    });
    await storage.ensureBucket(IMPORTS_BUCKET, { adminUrl: "http://admin", adminToken: "tok" });
    expect(calls.some((u) => u.includes("GetBucketInfo?globalAlias=marivo-imports"))).toBe(true);
    expect(calls.some((u) => u.endsWith("/v2/AllowBucketKey"))).toBe(true);
  });
});
