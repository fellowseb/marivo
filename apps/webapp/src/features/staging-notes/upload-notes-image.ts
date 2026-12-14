export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB, enforced server-side too
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export type EditorJsUploadResult =
  | { success: 1; file: { url: string } }
  | { success: 0; message?: string };

interface AuthLike {
  getToken: () => Promise<string | null>;
}

/**
 * Uploads one image file for a staging-notes page (#320). The file goes
 * through the API (`POST /notes-image`, raw body) because Garage's S3 API
 * has no CORS and would block a browser-direct presigned PUT. The API stores
 * it in the public notes-images bucket at a play-scoped uuid key and returns
 * the permanent public url, returned here in the Editor.js image-tool shape.
 */
export async function uploadNotesImage(
  auth: AuthLike,
  apiUrl: string,
  uri: string,
  file: File,
): Promise<EditorJsUploadResult> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type as AllowedImageType)) {
    return { success: 0, message: `Unsupported image type: ${file.type || "unknown"}` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { success: 0, message: `Image too large (max ${MAX_IMAGE_BYTES / 1024 / 1024} MB)` };
  }
  try {
    const token = await auth.getToken();
    const params = new URLSearchParams({
      uri,
      fileName: file.name,
      contentType: file.type,
    });
    const res = await fetch(`${apiUrl}/notes-image?${params}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": file.type,
      },
      body: file,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      return { success: 0, message: body?.message ?? `Upload failed (HTTP ${res.status})` };
    }
    const data = (await res.json()) as { url: string };
    return { success: 1, file: { url: data.url } };
  } catch (err) {
    return { success: 0, message: err instanceof Error ? err.message : "Upload failed" };
  }
}
