import { studyUsage } from "./study-offer";
import "server-only";
import { isSupabaseConfigured } from "./supabase/server";
import { logError } from "./logger";
import { NextResponse } from "next/server";
import { AiServiceUnavailableError } from "./ai";
import type { UsageReservationResult } from "./usage-limits";

export function buildAuthRequiredResponse(
  message = "Vui lòng đăng nhập để sử dụng tính năng này của Onie."
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      loginRequired: true,
    },
    { status: 401, headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function buildQuotaDeniedResponse(
  reservation: UsageReservationResult
): Promise<NextResponse> {
  return NextResponse.json(
    {
      error: reservation.error || "Bạn đã hết lượt sử dụng Onie trong kỳ hiện tại.",
      limitReached: reservation.limitReached,
      premiumCapReached: reservation.premiumCapReached,
      usage: reservation.limitReached ? await studyUsage(reservation.usage) : reservation.usage,
    },
    { status: reservation.httpStatus, headers: { "Cache-Control": "private, no-store" } }
  );
}

export function buildAiErrorResponse(
  err: unknown,
  fallbackMessage: string
): NextResponse {
  if (err instanceof Error && err.name === "AzureSpeechProviderError") {
    const kind =
      "kind" in err && typeof (err as { kind?: unknown }).kind === "string"
        ? (err as { kind: string }).kind
        : "provider_error";
    return NextResponse.json(
      {
        error:
          "Dịch vụ phân tích giọng nói Onie đang tạm thời gián đoạn. Bản ghi âm của bạn vẫn được giữ nguyên và lượt sử dụng không bị trừ — vui lòng thử lại sau giây lát.",
        code: kind,
        quotaDeducted: false,
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  if (err instanceof AiServiceUnavailableError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        quotaDeducted: false,
      },
      { status: err.status, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  logError("ai.route_unhandled_error", err instanceof Error ? err : new Error(String(err ?? "Unknown AI error")));
  return NextResponse.json(
    { error: fallbackMessage, quotaDeducted: false },
    { status: 500, headers: { "Cache-Control": "private, no-store" } }
  );
}

/** A grade is still useful when history storage or the usage badge is unavailable. */
export async function persistGradedSubmission(
  skill: "writing" | "speaking",
  mocked: boolean,
  save: () => Promise<{ id: string }[]>
) {
  if (!mocked) {
    try {
      const records = await save();
      // The development store can fall back to RAM on disk failure.
      if (!isSupabaseConfigured()) throw new Error("No durable storage confirmation");
      if (!records.length || records.some(row => !row?.id)) throw new Error("Missing submission ID");
      return { persisted: true, submissionId: records[0].id, submissionIds: records.map(row => row.id) };
    } catch (err) {
      // Never log essays, transcripts, raw provider responses or database row details.
      const code = err && typeof err === "object" && "code" in err ? String(err.code) : undefined;
      logError("graded_but_not_persisted", new Error("Submission storage not confirmed"), { skill, code });
    }
  }
  return {
    persisted: false,
    submissionId: null,
    submissionIds: [],
    warning: "Đã chấm bài nhưng chưa xác nhận lưu được vào lịch sử. Hãy giữ bản nháp và tải kết quả về.",
  };
}
