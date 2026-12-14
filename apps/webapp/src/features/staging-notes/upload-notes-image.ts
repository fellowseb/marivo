import type { useTRPCClient } from "../../trpc";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export type EditorJsUploadResult =
  | { success: 1; file: { url: string } }
  | { success: 0; message?: string };

/**
 * Uploads one image file for a staging-notes page (#320): asks the API for a
 * play-scoped presigned PUT url, uploads the file straight to Garage, and
 * returns the permanent public url in the Editor.js image-tool response shape.
 */
export async function uploadNotesImage(
  trpcClient: ReturnType<typeof useTRPCClient>,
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
    const { uploadUrl, publicUrl } = await trpcClient.stagingNotes.getImageUploadUrl.mutate({
      uri,
      fileName: file.name,
      contentType: file.type as AllowedImageType,
    });
    const res = await fetch(uploadUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });
    if (!res.ok) {
      return { success: 0, message: `Upload failed (HTTP ${res.status})` };
    }
    return { success: 1, file: { url: publicUrl } };
  } catch (err) {
    return { success: 0, message: err instanceof Error ? err.message : "Upload failed" };
  }
}
