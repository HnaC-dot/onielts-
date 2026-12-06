import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySameOrigin } from "@/lib/admin-auth";
import { readJsonBody } from "@/lib/request-json";
import { getCurrentUser } from "@/lib/auth";
import {
  getBandConversionTables,
  getIeltsTestBySlug,
  saveTestAttempt,
} from "@/lib/db";
import { checkRateLimit, getRequestClientKey } from "@/lib/rate-limit";
import { getScopedExamAnswers, selectListeningSubmissionSections } from "@/lib/exam-session";
import { gradeObjectiveTest } from "@/lib/test-grader";
import { getVietnamDateString } from "@/lib/utils";

const submitSchema = z.object({
  testSlug: z.string().min(1),
  answers: z.record(z.string(), z.string()),
  sectionId: z.string().min(1).max(100).optional(),
  groupId: z.string().min(1).max(100).optional(),
  listeningSectionId: z.string().min(1).max(100).optional(),
  listeningGroupId: z.string().min(1).max(100).optional(),
  durationSeconds: z.number().min(0).max(7200),
});

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: "Nguồn yêu cầu không hợp lệ." },
      { status: 403 }
    );
  }

  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để nộp bài thi." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    const rate = await checkRateLimit(
      `test-submit:${getRequestClientKey(req, user?.id)}`,
      20,
      60_000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Bạn nộp bài quá nhanh. Vui lòng thử lại sau ${rate.retryAfterSec} giây.`,
        },
        { status: 429 }
      );
    }

    const jsonResult = await readJsonBody(req);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = submitSchema.safeParse(jsonResult.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu nộp bài không hợp lệ" },
        { status: 400 }
      );
    }

    const isStaff = Boolean(
      user && (user.role === "admin" || user.role === "editor") && !user.is_locked
    );
    const [test, conversionTable] = await Promise.all([
      getIeltsTestBySlug(parsed.data.testSlug, isStaff),
      getBandConversionTables(),
    ]);

    if (!test) {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }

    const scopedSectionId = parsed.data.sectionId ?? parsed.data.listeningSectionId;
    const scopedGroupId = parsed.data.groupId ?? parsed.data.listeningGroupId;
    const sections = selectListeningSubmissionSections(test, scopedSectionId, scopedGroupId);
    if (!sections.length) return NextResponse.json({ error: "Không tìm thấy phần thi hoặc nhóm câu hỏi." }, { status: 400 });
    const answers = getScopedExamAnswers(sections.flatMap(section => section.questions), parsed.data.answers);
    const graded = gradeObjectiveTest({ ...test, sections }, answers, conversionTable);
    const vnToday = getVietnamDateString();

    const attempt = await saveTestAttempt({
      userId: user?.id ?? null,
      test,
      answers,
      rawScore: graded.rawScore,
      maxScore: graded.maxScore,
      bandScore: graded.bandScore ?? 0,
      breakdownByType: graded.breakdownByType,
      details: graded.details,
      durationSeconds: parsed.data.durationSeconds,
      vnToday,
    });

    return NextResponse.json({
      ok: true,
      attempt,
      graded,
      savedToAccount: Boolean(attempt),
    });
  } catch {
    return NextResponse.json({ error: "Lỗi chấm bài thi." }, { status: 500 });
  }
}
