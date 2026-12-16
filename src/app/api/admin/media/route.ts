import { NextResponse } from "next/server";
import { requireStaff, verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody, readBoundedBody } from "@/lib/request-json";
import { logError } from "@/lib/logger";
import { handleSignedMedia, listMediaAssets, uploadMediaAsset } from "@/lib/cms-media";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const rawKind = searchParams.get("kind") ?? "all";
  const kind = (
    ["all", "image", "svg", "audio", "pdf"].includes(rawKind) ? rawKind : "all"
  ) as "all" | "image" | "svg" | "audio" | "pdf";
  const folder = searchParams.get("folder") ?? "";
  const page = Number(searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(searchParams.get("pageSize") ?? "24") || 24;
  const includeUsage = searchParams.get("includeUsage") !== "0";

  const result = await listMediaAssets({
    q,
    kind,
    folder,
    page,
    pageSize,
    includeUsage,
  });

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ (CSRF origin mismatch)." },
      { status: 403 }
    );
  }

  const guard = await requireStaff("editor");
  if (!guard.ok) return guard.response;

  try {
    if (req.headers.get("content-type")?.includes("application/json")) {
      const body = await readJsonBody(req, 16_384);
      if (!body.ok) return body.response;
      const result = await handleSignedMedia(body.data, guard.user);
      return NextResponse.json(result, {
        status: result.ok ? 200 : result.status, headers: { "Cache-Control": "private, no-store" },
      });
    }
    const bounded = await readBoundedBody(req);
    if (!bounded.ok) return bounded.response;
    const formData = await bounded.body.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Thiếu tệp tải lên (field 'file')." },
        { status: 400 }
      );
    }

    if (file.size > 3_500_000) {
      return NextResponse.json({ error: "Tệp trên 3,5 MB cần tải trực tiếp lên Storage. Hãy tải lại trang." }, { status: 413 });
    }
    const folder = String(formData.get("folder") ?? "general");
    const altText = String(formData.get("altText") ?? "");
    const rawW = formData.get("width");
    const rawH = formData.get("height");
    const width = rawW && /^\d+$/.test(String(rawW)) ? Number(rawW) : null;
    const height = rawH && /^\d+$/.test(String(rawH)) ? Number(rawH) : null;

    const result = await uploadMediaAsset({
      file,
      folder,
      altText,
      width,
      height,
      actor: guard.user,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(
      { ok: true, asset: result.asset },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    logError("cms.media_upload_failed", undefined, { reason: err instanceof Error ? err.name : "unknown" });
    return NextResponse.json({ error: "Không thể tải tệp. Vui lòng thử lại." }, { status: 500 });
  }
}
