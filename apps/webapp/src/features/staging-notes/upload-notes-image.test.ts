import { describe, it, expect, vi, afterEach } from "vitest";
import { uploadNotesImage, MAX_IMAGE_BYTES } from "./upload-notes-image";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const auth = { getToken: vi.fn().mockResolvedValue("token-123") };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("uploadNotesImage (#320)", () => {
  it("POSTs the raw file to the API route with auth and returns the public url", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        url: "http://marivo-notes-images.web.garage.localhost:3902/plays/1/notes/a.png",
        key: "plays/1/notes/a.png",
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([PNG], "pic.png", { type: "image/png" });
    const res = await uploadNotesImage(auth, "http://localhost:3001", "play-uri", file);

    expect(res).toEqual({
      success: 1,
      file: { url: "http://marivo-notes-images.web.garage.localhost:3902/plays/1/notes/a.png" },
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "http://localhost:3001/notes-image?uri=play-uri&fileName=pic.png&contentType=image%2Fpng",
    );
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-123");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("image/png");
    expect(init.body).toBe(file);
  });

  it("rejects unsupported types and oversize files without any network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const svg = new File([PNG], "x.svg", { type: "image/svg+xml" });
    expect((await uploadNotesImage(auth, "http://api", "u", svg)).success).toBe(0);

    const big = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "big.png", { type: "image/png" });
    expect((await uploadNotesImage(auth, "http://api", "u", big)).success).toBe(0);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns success:0 with the server message on HTTP errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: "Forbidden" }),
      }),
    );
    const file = new File([PNG], "pic.png", { type: "image/png" });
    expect(await uploadNotesImage(auth, "http://api", "u", file)).toEqual({
      success: 0,
      message: "Forbidden",
    });
  });
});
