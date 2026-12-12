import type { CompressedUploadResult } from "./image-compress";
import type { MediaAsset } from "./types";

async function postMedia(input: FormData | Record<string, unknown>) {
  const res = await fetch("/api/admin/media", {
    method: "POST",
    ...(input instanceof FormData
      ? { body: input }
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(data?.error || (res.status === 413
    ? "Tệp quá lớn. Giới hạn ảnh 5 MB, PDF 10 MB, âm thanh 25 MB." : "Tải tệp thất bại."));
  return data;
}

export async function uploadCmsFile(
  { file, width, height }: CompressedUploadResult, folder: string
): Promise<MediaAsset> {
  if (file.size <= 3_500_000) {
    const form = new FormData();
    form.set("file", file);
    form.set("folder", folder);
    if (width) form.set("width", String(width));
    if (height) form.set("height", String(height));
    return (await postMedia(form)).asset;
  }
  const signed = await postMedia({
    action: "sign", name: file.name, mimeType: file.type, size: file.size, folder, width, height,
  });
  const { createSupabaseBrowserClient } = await import("./supabase/client");
  const client = createSupabaseBrowserClient();
  if (!client) throw new Error("Storage chưa sẵn sàng.");
  const { error } = await client.storage.from("cms-media")
    .uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type, upsert: false });
  if (error) throw new Error("Không thể tải lên Storage. Kiểm tra kết nối và dung lượng tệp.");
  return (await postMedia({ action: "complete", ticket: signed.ticket })).asset;
}
