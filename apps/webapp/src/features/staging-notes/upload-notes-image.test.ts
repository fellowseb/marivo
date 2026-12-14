import { describe, it, expect, vi, afterEach } from "vitest";
import { uploadNotesImage, MAX_IMAGE_BYTES } from "./upload-notes-image";

function mockClient(mutate: (input: unknown) => Promise<unknown>) {
  return {
    stagingNotes: { getImageUploadUrl: { mutate } },
  } as never;
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadNotesImage (#320)", () => {
  it("gets a presigned url, PUTs the file with its content type, returns the public url", async () => {
    const mutate = vi.fn().mockResolvedValue({
      uploadUrl: "https://garage/put?x=1",
      publicUrl: "http://marivo-notes-images.web.garage.localhost:3902/plays/1/notes/a.png",
      key: "plays/1/notes/a.png",
      expiresAt: new Date(),
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([PNG], "pic.png", { type: "image/png" });
    const res = await uploadNotesImage(mockClient(mutate), "play-uri", file);

    expect(res).toEqual({
      success: 1,
      file: { url: "http://marivo-notes-images.web.garage.localhost:3902/plays/1/notes/a.png" },
    });
    expect(mutate).toHaveBeenCalledWith({
      uri: "play-uri",
      fileName: "pic.png",
      contentType: "image/png",
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://garage/put?x=1");
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("image/png");
    expect(init.body).toBe(file);
  });

  it("rejects unsupported types and oversize files without any network call", async () => {
    const mutate = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const client = mockClient(mutate);

    const svg = new File([PNG], "x.svg", { type: "image/svg+xml" });
    expect((await uploadNotesImage(client, "u", svg)).success).toBe(0);

    const big = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "big.png", { type: "image/png" });
    expect((await uploadNotesImage(client, "u", big)).success).toBe(0);

    expect(mutate).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns success:0 when the PUT fails or the mutation throws", async () => {
    const mutate = vi.fn().mockResolvedValue({
      uploadUrl: "https://garage/put",
      publicUrl: "http://x/y.png",
      key: "k",
      expiresAt: new Date(),
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    const file = new File([PNG], "pic.png", { type: "image/png" });
    const res = await uploadNotesImage(mockClient(mutate), "u", file);
    expect(res.success).toBe(0);

    const failing = mockClient(vi.fn().mockRejectedValue(new Error("FORBIDDEN")));
    vi.stubGlobal("fetch", vi.fn());
    const res2 = await uploadNotesImage(failing, "u", file);
    expect(res2).toEqual({ success: 0, message: "FORBIDDEN" });
  });
});
