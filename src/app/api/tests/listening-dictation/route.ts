import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { getIeltsTestBySlug } from "@/lib/db";
import { buildListeningDictation, isDictationAnswerCorrect } from "@/lib/listening/dictation";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";
import { withServerTtlCache } from "@/lib/server-ttl-cache";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const MAX_DICTATION_BODY_BYTES = 32_768;
const DICTATION_KEY_TTL_MS = 300_000;

const submission = z.object({
  slug: z.string().min(1).max(120),
  answers: z.record(z.string().regex(/^(?:[1-9]|[1-3][0-9]|40)$/), z.string().max(300)),
});

async function getDictationGradingKey(slug: string) {
  return withServerTtlCache(
    `catalog:tests:dictation:${slug}`,
    async () => {
      const test = await getIeltsTestBySlug(slug);
      const exercise = test && buildListeningDictation(test);
      if (!exercise || !Object.keys(exercise.key).length) return null;
      return { key: exercise.key, accepted: exercise.accepted };
    },
    DICTATION_KEY_TTL_MS
  );
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để kiểm tra đáp án." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }
  const rate = await checkRateLimit(`listening-dictation:${getRequestClientKey(req, user.id)}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Bạn kiểm tra đáp án quá nhanh. Hãy thử lại sau." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rate.retryAfterSec),
        },
      }
    );
  }
  const body = await readJsonBody(req, MAX_DICTATION_BODY_BYTES);
  if (!body.ok) return body.response;
  const parsed = submission.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Dữ liệu nghe chép không hợp lệ." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }
  const gradingKey = await getDictationGradingKey(parsed.data.slug);
  if (!gradingKey) {
    return NextResponse.json(
      { error: "Đề này chưa có bài nghe chép." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const attemptedEntries = Object.entries(gradingKey.key).filter(
    ([number]) => (parsed.data.answers[number] ?? "").trim().length > 0
  );
  if (attemptedEntries.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng điền ít nhất 1 ô trống trước khi kiểm tra đáp án." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Only reveal expected dictation phrases for blanks the learner actually attempted
  const results = Object.fromEntries(
    attemptedEntries.map(([number, expected]) => [
      number,
      {
        expected,
        correct: isDictationAnswerCorrect(
          parsed.data.answers[number] ?? "",
          expected,
          gradingKey.accepted[Number(number)]
        ),
      },
    ])
  );
  return NextResponse.json(results, { headers: NO_STORE_HEADERS });
}
