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
import { EXAM_DRAFT_OWNER_HEADER, getScopedExamAnswers, selectListeningSubmissionSections } from "@/lib/exam-session";
import { gradeObjectiveTest } from "@/lib/test-grader";
import { getVietnamDateString } from "@/lib/utils";

const submitSchema = z.object({
  testSlug: z.string().min(1),
  submissionId: z.string().regex(/^[0-9a-f]{32}$/).optional(),
  answers: z.record(z.string(), z.string()),
  sectionId: z.string().min(1).max(100).optional(),
  groupId: z.string().min(1).max(100).optional(),
  listeningSectionId: z.string().min(1).max(100).optional(),
  listeningGroupId: z.string().min(1).max(100).optional(),
  durationSeconds: z.number().min(0).max(7200),
  sectionDurations: z.record(z.string().max(100), z.number().min(0).max(7200)).optional(),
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
    const owner = req.headers.get(EXAM_DRAFT_OWNER_HEADER);
    if (user && owner && owner !== user.id) {
      return NextResponse.json({ error: "Tài khoản đã thay đổi. Vui lòng mở lại đề để tiếp tục." }, { status: 409 });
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

    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để nộp bài thi." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const scopedSectionId = parsed.data.sectionId ?? parsed.data.listeningSectionId;
    const scopedGroupId = parsed.data.groupId ?? parsed.data.listeningGroupId;
    const sections = selectListeningSubmissionSections(test, scopedSectionId, scopedGroupId);
    if (!sections.length) return NextResponse.json({ error: "Không tìm thấy phần thi hoặc nhóm câu hỏi." }, { status: 400 });
    const answers = getScopedExamAnswers(sections.flatMap(section => section.questions), parsed.data.answers);
    const graded = gradeObjectiveTest({ ...test, sections }, answers, conversionTable);
    if (parsed.data.sectionDurations) {
      const cleanDurations: Record<string, number> = {};
      for (const section of sections) {
        const raw = parsed.data.sectionDurations[section.id];
        if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
          cleanDurations[section.id] = Math.min(7200, Math.round(raw));
        }
      }
      if (Object.keys(cleanDurations).length > 0) {
        graded.sectionDurations = cleanDurations;
      }
    }

    const vnToday = getVietnamDateString();

    const attempt = await saveTestAttempt({
      userId: user?.id ?? null,
      test,
      answers,
      result: graded,
      submissionId: parsed.data.submissionId,
      durationSeconds: parsed.data.durationSeconds,
      vnToday,
    });

    if (!attempt) {
      return NextResponse.json({ error: "Chưa lưu được kết quả. Vui lòng thử nộp lại." }, { status: 503 });
    }
    const { submission_result: result = graded, ...savedAttempt } = attempt;
    return NextResponse.json({
      ok: true,
      attempt: savedAttempt,
      graded: result ?? graded,
      savedToAccount: true,
    });
  } catch {
    return NextResponse.json({ error: "Lỗi chấm bài thi." }, { status: 500 });
  }
}
