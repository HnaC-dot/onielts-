import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { getCurrentUser } from "@/lib/auth";
import { getIeltsTestBySlug } from "@/lib/db";
import { buildListeningDictation, normalizeDictationPhrase } from "@/lib/listening/dictation";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-json";

const submission = z.object({
  slug: z.string().min(1).max(120),
  answers: z.record(z.string().regex(/^(?:[1-9]|[1-3][0-9]|40)$/), z.string().max(300)),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để kiểm tra đáp án." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  const rate = await checkRateLimit(`listening-dictation:${getRequestClientKey(req, user.id)}`, 20, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "Bạn kiểm tra đáp án quá nhanh. Hãy thử lại sau." }, { status: 429 });
  const body = await readJsonBody(req);
  if (!body.ok) return body.response;
  const parsed = submission.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "Dữ liệu nghe chép không hợp lệ." }, { status: 400 });
  const test = await getIeltsTestBySlug(parsed.data.slug);
  const exercise = test && buildListeningDictation(test);
  if (!exercise || !Object.keys(exercise.key).length) return NextResponse.json({ error: "Đề này chưa có bài nghe chép." }, { status: 404 });

  const attemptedEntries = Object.entries(exercise.key).filter(
    ([number]) => (parsed.data.answers[number] ?? "").trim().length > 0
  );
  if (attemptedEntries.length === 0) {
    return NextResponse.json(
      { error: "Vui lòng điền ít nhất 1 ô trống trước khi kiểm tra đáp án." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  // Only reveal expected dictation phrases for blanks the learner actually attempted
  const results = Object.fromEntries(
    attemptedEntries.map(([number, expected]) => [
      number,
      {
        expected,
        correct:
          normalizeDictationPhrase(parsed.data.answers[number] ?? "") ===
          normalizeDictationPhrase(expected),
      },
    ])
  );
  return NextResponse.json(results, { headers: { "Cache-Control": "private, no-store" } });
}
