import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import {
  recordAuditLog,
  requireStaff,
  verifySameOrigin,
} from "@/lib/admin-auth";
import { adminUpdateBandRows, getBandConversionTables } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const bandUpdateSchema = z.object({
  rows: z
    .array(
      z.object({
        id: z.string().min(1),
        min_raw: z.coerce.number().int().min(0).max(40),
        max_raw: z.coerce.number().int().min(0).max(40),
        band_score: z.coerce.number().min(0).max(9),
      })
    )
    .min(1)
    .max(60),
});

export async function GET() {
  const guard = await requireStaff("admin");
  if (!guard.ok) return guard.response;

  const rows = await getBandConversionTables();
  return NextResponse.json(
    { rows },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ (CSRF origin mismatch)." },
      { status: 403 }
    );
  }
  const guard = await requireStaff("admin");
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body JSON không hợp lệ." }, { status: 400 });
  }

  const parsed = bandUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu bảng quy đổi Band không hợp lệ.", issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  for (const row of parsed.data.rows) {
    if (row.max_raw < row.min_raw) {
      return NextResponse.json(
        { error: `Mức Band ${row.band_score}: số câu tối đa (${row.max_raw}) phải >= tối thiểu (${row.min_raw}).` },
        { status: 400 }
      );
    }
    // MASTER-079: Band score must be a multiple of 0.5 (0.0 .. 9.0)
    if (Math.abs(row.band_score * 2 - Math.round(row.band_score * 2)) > 1e-6) {
      return NextResponse.json(
        { error: `Mức Band ${row.band_score} không hợp lệ — điểm IELTS phải là bội số của 0.5.` },
        { status: 400 }
      );
    }
  }

  // MASTER-079: Validate merged table per affected skill (no overlaps, no gaps across 0..40, monotonic bands)
  const existingRows = await getBandConversionTables();
  const patchById = new Map(parsed.data.rows.map((r) => [r.id, r]));
  const touchedSkills = new Set(
    existingRows.filter((r) => patchById.has(r.id)).map((r) => r.skill)
  );
  for (const skill of touchedSkills) {
    const merged = existingRows
      .filter((r) => r.skill === skill)
      .map((r) => {
        const p = patchById.get(r.id);
        return p ? { ...r, min_raw: p.min_raw, max_raw: p.max_raw, band_score: p.band_score } : r;
      })
      .sort((a, b) => a.min_raw - b.min_raw || a.max_raw - b.max_raw);

    if (merged.length === 0) continue;
    if (merged[0].min_raw !== 0 || merged[merged.length - 1].max_raw !== 40) {
      return NextResponse.json(
        {
          error: `Bảng quy đổi ${skill} phải phủ kín liên tục từ 0 đến 40 câu đúng (hiện đang là ${merged[0].min_raw}..${merged[merged.length - 1].max_raw}).`,
        },
        { status: 400 }
      );
    }
    for (let i = 1; i < merged.length; i += 1) {
      const prev = merged[i - 1];
      const curr = merged[i];
      if (curr.min_raw <= prev.max_raw) {
        return NextResponse.json(
          {
            error: `Bảng quy đổi ${skill} có khoảng bị chồng lấn giữa ${prev.min_raw}-${prev.max_raw} và ${curr.min_raw}-${curr.max_raw}.`,
          },
          { status: 400 }
        );
      }
      if (curr.min_raw !== prev.max_raw + 1) {
        return NextResponse.json(
          {
            error: `Bảng quy đổi ${skill} bị hở khoảng điểm giữa ${prev.max_raw} và ${curr.min_raw}.`,
          },
          { status: 400 }
        );
      }
      if (curr.band_score < prev.band_score) {
        return NextResponse.json(
          {
            error: `Bảng quy đổi ${skill} không đơn điệu tăng: Band ${curr.band_score} thấp hơn mức liền trước (${prev.band_score}).`,
          },
          { status: 400 }
        );
      }
    }
  }

  await adminUpdateBandRows(parsed.data.rows);

  await recordAuditLog({
    actor: guard.user,
    action: "update_band_table",
    entityType: "band_conversion",
    entityLabel: `${parsed.data.rows.length} mức quy đổi`,
    summary: `Cập nhật ${parsed.data.rows.length} dòng trong Bảng quy đổi điểm Band IELTS`,
  });

  try {
    revalidateTag("cms-band-tables", { expire: 0 });
    revalidatePath("/band-calculator");
    revalidatePath("/tests");
    revalidatePath("/admin/band-tables");
  } catch {
    // ignore outside Next request context
  }

  const updated = await getBandConversionTables();
  return NextResponse.json(
    { ok: true, rows: updated },
    { headers: { "Cache-Control": "no-store" } }
  );
}
