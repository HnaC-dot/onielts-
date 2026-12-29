import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  HelpCircle,
  Lock,
  Mic,
  PenTool,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildQuizTestJsonLd,
  cleanMetaDescription,
  serializeJsonLd,
  truncateMetaDescription,
} from "@/lib/seo-utils";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { getQuestionTypeLabel } from "@/lib/progress-shared";
import { readingPassageTitle } from "@/lib/reading-display";
import { practiceGuides } from "@/lib/practice-guides";
import {
  detectWritingTaskProfile,
  extractNamedReadingPassages,
  getTestCollectionBlogHub,
} from "@/lib/seo-clusters";
import { getTestSource, TEST_SOURCE_LABELS } from "@/lib/test-sources";
import type { IeltsTest, QuestionType, SeoFaqItem } from "@/lib/types";
import type { WritingTest } from "@/lib/writing.types";
import type { SpeakingTest } from "@/lib/speaking.types";
import { ViewTestBeacon } from "./view-test-beacon";

interface RelatedLink {
  slug: string;
  title: string;
  href: string;
  skillLabel: string;
}

export interface ExamSeoLandingGateProps {
  skill: IeltsTest["skill"];
  slug: string;
  titleVi: string;
  titleEn: string;
  descriptionVi: string;
  descriptionEn: string;
  module: "academic" | "general";
  durationMinutes: number;
  questionCount: number;
  pathname: string;
  loginHref: string;
  updatedAt?: string;
  keywords?: string[];
  isEn: boolean;
  /** Optional full Reading/Listening test (sanitized — zero answers ever rendered) */
  objectiveTest?: IeltsTest;
  /** Optional Writing exam metadata */
  writingTest?: WritingTest;
  /** Optional Speaking exam metadata */
  speakingTest?: SpeakingTest;
  speakingTopics?: [string, string, string];
  faqItems?: SeoFaqItem[];
  /** Related tests in same collection for strong internal linking */
  relatedTests?: RelatedLink[];
}

function cleanPlainPrompt(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{\s*\d+\s*\}\}/g, "______")
    .replace(/\\\*/g, "*")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPreviewSnippet(raw?: string, maxLen = 210): string {
  const plain = cleanPlainPrompt(raw);
  if (!plain) return "";
  const formatted = plain.replace(/^([A-H])\s+(?=[A-Z])/, "[$1] ");
  return truncateMetaDescription(formatted, maxLen);
}

function capitalizeHeading(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toLocaleUpperCase("vi-VN") + trimmed.slice(1);
}

export function ExamSeoLandingGate({
  skill,
  slug,
  titleVi,
  titleEn,
  descriptionVi,
  descriptionEn,
  module,
  durationMinutes,
  questionCount,
  pathname,
  loginHref,
  updatedAt,
  keywords,
  isEn,
  objectiveTest,
  writingTest,
  speakingTest,
  speakingTopics,
  faqItems,
  relatedTests = [],
}: ExamSeoLandingGateProps) {
  const displayTitle = isEn ? titleEn : titleVi;
  const practiceGuide = practiceGuides[slug];
  const displayDesc = cleanMetaDescription(
    (isEn ? descriptionEn : descriptionVi) || descriptionVi || descriptionEn
  );

  const skillMeta = {
    reading: {
      label: "IELTS Reading",
      hubHref: READING_TESTS_HUB,
      hubName: isEn ? "IELTS Reading Tests" : "Kho đề IELTS Reading",
      icon: BookOpen,
      unitLabel: isEn ? "questions" : "câu hỏi",
      featureBullets: isEn
        ? [
            "Computer-delivered split-screen interface with passage highlighter & note-taking",
            "Instant Band 0.0–9.0 scoring upon submission",
            "Bilingual Vietnamese–English answer explanations with passage evidence",
            "Practice full 60-minute mock test or train by individual Passage",
          ]
        : [
            "Giao diện phòng thi chuẩn máy tính (CBT) chia 2 cột, hỗ trợ highlight & ghi chú ngay trên bài đọc",
            "Chấm điểm tự động theo thang Band 0.0–9.0 ngay sau khi nộp bài",
            "Đáp án & lời giải thích song ngữ Việt – Anh kèm dẫn chứng nguyên văn từ bài đọc",
            "Hỗ trợ thi thử đủ 60 phút hoặc luyện tập riêng từng Passage 1–3",
          ],
    },
    listening: {
      label: "IELTS Listening",
      hubHref: LISTENING_TESTS_HUB,
      hubName: isEn ? "IELTS Listening Tests" : "Kho đề IELTS Listening",
      icon: Headphones,
      unitLabel: isEn ? "questions" : "câu hỏi",
      featureBullets: isEn
        ? [
            "High-clarity audio player with full interactive transcript review",
            "Instant Band scoring and detailed Vietnamese–English explanations",
            "Dictation mode to train listening accuracy sentence by sentence",
            "Practice full 40-question test or filter by question type",
          ]
        : [
            "Âm thanh chuẩn rõ nét kèm đầy đủ Audio Script (Transcript) đối chiếu sau khi nộp bài",
            "Tự động chấm điểm Band IELTS Listening và giải thích chi tiết từng câu hỏi",
            "Tích hợp chế độ Chép chính tả (Dictation) nghe và gõ lại từng câu",
            "Thi thử trọn bộ 4 Part (40 câu) hoặc luyện chuyên sâu theo từng dạng câu hỏi",
          ],
    },
    writing: {
      label: "IELTS Writing",
      hubHref: "/writing",
      hubName: isEn ? "IELTS Writing Tests" : "Kho đề IELTS Writing",
      icon: PenTool,
      unitLabel: isEn ? "tasks" : "phần thi",
      featureBullets: isEn
        ? [
            "Official computer-delivered Writing workspace with live word counter & timer",
            "Includes original Task 1 charts/diagrams and Task 2 essay prompts",
            "Onie scores your writing across all 4 official IELTS criteria (TR, CC, LR, GRA)",
            "Inline grammar/vocabulary feedback and Band 8+ polished rewrite",
          ]
        : [
            "Phòng thi Writing chuẩn máy tính có bộ đếm từ, đồng hồ 60 phút và ảnh biểu đồ gốc Task 1",
            "Chấm bài tự động với Onie theo đủ 4 tiêu chí chính thức (TR, CC, LR, GRA)",
            "Gạch chân lỗi ngữ pháp – từ vựng trực tiếp trên bài viết kèm gợi ý nâng cấp Band 8+",
            "Hỗ trợ luyện đủ cả Task 1 & Task 2 hoặc chọn làm riêng từng Task",
          ],
    },
    speaking: {
      label: "IELTS Speaking",
      hubHref: "/speaking",
      hubName: isEn ? "IELTS Speaking Tests" : "Kho đề IELTS Speaking",
      icon: Mic,
      unitLabel: isEn ? "parts" : "phần thi",
      featureBullets: isEn
        ? [
            "Complete Parts 1–3 simulation with examiner audio and Part 2 Cue Card",
            "Direct microphone recording inside the browser",
            "Onie assesses your speaking across Fluency, Lexical Resource, Grammar & Pronunciation",
            "Practice full speaking mock test or drill individual Parts 1, 2, or 3",
          ]
        : [
            "Mô phỏng trọn vẹn 3 phần thi IELTS Speaking (Part 1, Cue Card Part 2 và Part 3)",
            "Giọng đọc giám khảo Anh–Anh chuẩn xác, thu âm trả lời trực tiếp trên trình duyệt",
            "Chấm điểm Speaking với Onie chi tiết 4 tiêu chí kèm gợi ý nâng cấp câu trả lời Band 8+",
            "Chọn thi full 3 Part hoặc luyện tập trung từng phần theo nhu cầu",
          ],
    },
  }[skill];

  const SkillIcon = skillMeta.icon;
  const sourceKey = getTestSource({ slug, title_vi: titleVi, title_en: titleEn });
  const sourceLabel = TEST_SOURCE_LABELS[sourceKey][isEn ? "en" : "vi"];
  const namedPassages =
    skill === "reading" ? extractNamedReadingPassages(objectiveTest?.sections) : [];
  const collectionBlogHub = getTestCollectionBlogHub({
    slug,
    title_vi: titleVi,
    title_en: titleEn,
    skill,
  });

  const passageSpecificFaq: SeoFaqItem[] =
    skill === "reading" && namedPassages.length > 0
      ? [
          isEn
            ? {
                question: `Where can I find ${namedPassages[0]} reading answers and explanations?`,
                answer: `All ${questionCount} questions for ${namedPassages.join(", ")} (${titleEn}) are available on Ôn IELTS. Try Passage 1 (${namedPassages[0]}) immediately without signing in, then sign in for free when submitting to unlock full verified answers, Band score conversion, and exact passage evidence.`,
              }
            : {
                question: `Đáp án và giải thích bài đọc ${namedPassages.join(", ")} ở đâu?`,
                answer: `Trọn bộ ${questionCount} câu hỏi của ${titleVi} gồm các bài đọc ${namedPassages.join(", ")} đều có sẵn đáp án kiểm định và giải thích dẫn chứng song ngữ Việt–Anh trên Ôn IELTS. Bạn có thể làm thử ngay Passage 1 (${namedPassages[0]}) không cần đăng nhập và nộp bài để xem đầy đủ đáp án kèm vị trí trích dẫn trong bài.`,
              },
        ]
      : [];

  const faqs = faqItems ?? (skill === "writing"
    ? (isEn
      ? [
          {
            question: `Does ${titleEn} include AI scoring and detailed feedback?`,
            answer: `Yes. After signing in for free and submitting your essay on Ôn IELTS, Onie AI estimates your Band score across all 4 official criteria (TR, CC, LR, GRA) with inline grammar/vocabulary edits and Band 8+ suggestions.`,
          },
          {
            question: `Is practicing ${titleEn} free on Ôn IELTS?`,
            answer: `Yes. A free account includes the full computer-delivered Writing workspace with timer, word counter, auto-save, and free monthly Writing evaluations with Onie AI.`,
          },
          {
            question: `How many tasks are in ${titleEn} and how long does it take?`,
            answer: `The standard duration is ${durationMinutes} minutes with ${questionCount} tasks (Task 1 & Task 2). You can practise the full test or write each task separately.`,
          },
        ]
      : [
          {
            question: `Đề ${titleVi} có chấm điểm và nhận xét chi tiết không?`,
            answer: `Có. Sau khi đăng nhập miễn phí và nộp bài trên Ôn IELTS, trợ lý AI Onie chấm điểm Band tham khảo theo đủ 4 tiêu chí (TR, CC, LR, GRA), gạch chân lỗi ngữ pháp – từ vựng trực tiếp và gợi ý nâng cấp Band 8+.`,
          },
          {
            question: `Làm đề ${titleVi} trên Ôn IELTS có miễn phí không?`,
            answer: `Có. Tài khoản miễn phí được mở phòng thi Writing chuẩn máy tính có bộ đếm từ, đồng hồ 60 phút, tự động lưu bài và tặng lượt chấm Writing miễn phí mỗi tháng cùng trợ lý AI Onie.`,
          },
          {
            question: `Đề ${titleVi} gồm mấy phần và làm trong bao lâu?`,
            answer: `Đề có thời lượng tiêu chuẩn ${durationMinutes} phút gồm ${questionCount} phần thi (Task 1 & Task 2). Bạn có thể luyện đủ cả 2 Task hoặc chọn viết riêng từng Task.`,
          },
        ])
    : [
        ...passageSpecificFaq,
        ...(isEn
          ? [
              {
                question: `Does ${titleEn} include full answers and explanations?`,
                answer: `Yes. After signing in for free and submitting your test on Ôn IELTS, you receive instant Band scoring and detailed bilingual explanations for every question.`,
              },
              {
                question: `Is practicing ${titleEn} free on Ôn IELTS?`,
                answer: `Yes, you can create a free account and practice ${titleEn} in our computer-delivered exam room with full timer, auto-save, and progress tracking.`,
              },
              {
                question: `How long does ${titleEn} take?`,
                answer: `The standard duration is ${durationMinutes} minutes with ${questionCount} ${skillMeta.unitLabel}, and you can also practise individual parts at your own pace.`,
              },
            ]
          : [
              {
                question: `Đề ${titleVi} có đáp án và giải thích chi tiết không?`,
                answer: `Có. Sau khi đăng nhập miễn phí và nộp bài trên Ôn IELTS, hệ thống chấm điểm Band ngay lập tức và hiển thị đáp án kèm lời giải thích song ngữ Việt – Anh chi tiết cho từng câu.`,
              },
              {
                question: `Làm đề ${titleVi} trên Ôn IELTS có miễn phí không?`,
                answer: `Có. Bạn chỉ cần đăng nhập tài khoản miễn phí để mở phòng thi chuẩn máy tính, lưu bài làm dở tự động và theo dõi lịch sử điểm số của mình.`,
              },
              {
                question: `Đề ${titleVi} gồm bao nhiêu câu và làm trong bao lâu?`,
                answer: `Đề có thời lượng tiêu chuẩn ${durationMinutes} phút gồm ${questionCount} ${skillMeta.unitLabel}. Bạn có thể thi thử toàn bộ đề hoặc chọn luyện riêng từng phần.`,
              },
            ]),
      ]);

  const loginBenefits = skill === "speaking"
    ? isEn
      ? "Try Part 1 right away — sign in for free when submitting to get your indicative Band score and Onie AI feedback."
      : "Nghe câu hỏi và thu âm thử Part 1 ngay — đăng nhập miễn phí khi nộp bài để nhận điểm Band và góp ý từ trợ lý AI Onie."
    : skill === "writing"
    ? isEn
      ? "Try Task 1 right away with live word count and auto-save — sign in for free when submitting to get 4-criteria Onie AI grading."
      : "Viết thử Task 1 ngay với bộ đếm từ và tự động lưu bài — đăng nhập miễn phí khi nộp để AI Onie chấm điểm 4 tiêu chí."
    : isEn
      ? "Try Part 1 right away with no sign-in — sign in for free (10s) when submitting to grade your test, get your Band score, and unlock bilingual explanations."
      : "Làm thử Phần 1 ngay không cần đăng nhập — khi nộp bài chỉ cần đăng nhập miễn phí (10 giây) để chấm điểm, giữ nguyên bài vừa làm và xem giải thích song ngữ.";

  const part1TrialHref =
    skill === "writing" ? `${pathname}?part=1` : `${pathname}?mode=part&part=1`;
  const part1Label =
    skill === "reading"
      ? isEn
        ? "Try Passage 1 free"
        : "Làm thử Passage 1 miễn phí"
      : skill === "writing"
      ? isEn
        ? "Try Task 1 free"
        : "Viết thử Task 1 miễn phí"
      : isEn
      ? "Try Part 1 free"
      : "Làm thử Part 1 miễn phí";

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề thi IELTS", pathname: "/tests" },
    { name: skillMeta.hubName, pathname: skillMeta.hubHref },
    { name: displayTitle, pathname },
  ]);

  const quizJsonLd = buildQuizTestJsonLd({
    name: displayTitle,
    description: displayDesc,
    pathname,
    skill,
    module,
    durationMinutes,
    questionCount,
    keywords,
    dateModified: updatedAt,
  });

  const faqJsonLd = buildFaqPageJsonLd(faqs);

  const skillTone = {
    reading: {
      heroBorder: "border-emerald-200/90 dark:border-emerald-900/70",
      badgeCls: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300",
      ctaBox: "border-emerald-200/90 bg-emerald-50/35 dark:border-emerald-900/70 dark:bg-emerald-950/25",
    },
    listening: {
      heroBorder: "border-sky-200/90 dark:border-sky-900/70",
      badgeCls: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-300",
      ctaBox: "border-sky-200/90 bg-sky-50/35 dark:border-sky-900/70 dark:bg-sky-950/25",
    },
    writing: {
      heroBorder: "border-amber-200/90 dark:border-amber-900/70",
      badgeCls: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
      ctaBox: "border-amber-200/90 bg-amber-50/35 dark:border-amber-900/70 dark:bg-amber-950/25",
    },
    speaking: {
      heroBorder: "border-rose-200/90 dark:border-rose-900/70",
      badgeCls: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-300",
      ctaBox: "border-rose-200/90 bg-rose-50/35 dark:border-rose-900/70 dark:bg-rose-950/25",
    },
  }[skill];

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-12 space-y-5 sm:space-y-8">
      <ViewTestBeacon testSlug={slug} skill={skill} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(quizJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400">
          {isEn ? "Home" : "Trang chủ"}
        </Link>
        <span>/</span>
        <Link href="/tests" className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400">
          {isEn ? "IELTS Tests" : "Kho đề IELTS"}
        </Link>
        <span>/</span>
        <Link href={skillMeta.hubHref} className="hover:text-emerald-700 hover:underline dark:hover:text-emerald-400">
          {skillMeta.hubName}
        </Link>
        <span>/</span>
        <span className="font-medium text-slate-700 dark:text-slate-200">{displayTitle}</span>
      </nav>

      {/* Hero Header + Login Gate CTA */}
      <Card className={`overflow-hidden ${skillTone.heroBorder} bg-white p-5 sm:p-8 shadow-none dark:bg-slate-900`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${skillTone.badgeCls}`}>
            <SkillIcon className="h-3.5 w-3.5" />
            {skillMeta.label}
          </span>
          <Badge variant="secondary">{module === "academic" ? "Academic" : "General Training"}</Badge>
          {sourceKey !== "other" && <Badge variant="secondary">{sourceLabel}</Badge>}
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Clock className="h-3.5 w-3.5" />
            {durationMinutes} {isEn ? "min" : "phút"} · {questionCount} {skillMeta.unitLabel}
          </span>
        </div>

        <h1 className="ht-tests-h1 mt-4 text-balance [overflow-wrap:anywhere] text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {displayTitle}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {displayDesc}
        </p>

        {/* Primary Trial + Login CTA Box */}
        <div className={`mt-5 flex flex-col gap-4 rounded-2xl border p-4 sm:mt-6 sm:p-5 md:flex-row md:items-center md:justify-between ${skillTone.ctaBox}`}>
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              {isEn
                ? "Try Part 1 right now — no sign-in needed"
                : "Làm thử Phần 1 ngay — không cần đăng nhập"}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {loginBenefits}
            </p>
            <p className="pt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {skill === "writing"
                ? isEn
                  ? "Sign in for free anytime to unlock Task 2, full tests, and Band history."
                  : "Đăng nhập miễn phí khi muốn mở khóa Task 2, làm full đề hoặc lưu lịch sử điểm Band."
                : skill === "speaking"
                ? isEn
                  ? "Sign in for free anytime to unlock Parts 2–3, full tests, and Band history."
                  : "Đăng nhập miễn phí khi muốn mở khóa Part 2, 3, làm full đề hoặc lưu lịch sử điểm Band."
                : skill === "reading"
                ? isEn
                  ? "Sign in for free anytime to unlock Passages 2–3, full tests, and Band history."
                  : "Đăng nhập miễn phí khi muốn mở khóa Passage 2, 3, làm full đề hoặc lưu lịch sử điểm Band."
                : isEn
                ? "Sign in for free anytime to unlock Parts 2–4, full tests, and Band history."
                : "Đăng nhập miễn phí khi muốn mở khóa Part 2, 3, 4, làm full đề hoặc lưu lịch sử điểm Band."}
            </p>
          </div>
          <div className="flex w-full shrink-0 flex-col gap-2 sm:flex-row md:w-auto">
            <Link
              href={part1TrialHref}
              rel="nofollow"
              prefetch={false}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-12 h-auto w-full shrink-0 gap-1.5 whitespace-normal px-3 py-3 text-center text-sm sm:gap-2 sm:px-5 sm:text-base md:w-auto",
              )}
            >
              <Sparkles aria-hidden className="hidden size-4 shrink-0 sm:block" />
              <span>{part1Label}</span>
              <ArrowRight aria-hidden className="size-4 shrink-0" />
            </Link>
            <Link
              href={loginHref}
              rel="nofollow"
              prefetch={false}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "min-h-12 h-auto w-full shrink-0 gap-1.5 whitespace-normal px-3 py-3 text-center text-sm sm:px-4 md:w-auto",
              )}
            >
              <Lock aria-hidden className="size-3.5 shrink-0" />
              <span className="sm:hidden">{isEn ? "Sign in to start" : "Đăng nhập để làm bài"}</span>
              <span className="hidden sm:inline">{isEn ? "Sign in for Full Test" : "Đăng nhập để làm Full đề"}</span>
            </Link>
          </div>
        </div>
      </Card>

      {/* Structured Content Breakdown (Passages / Parts / Tasks) — High-Value SEO Content */}
      {objectiveTest && objectiveTest.sections.length > 0 && (
        <section className="space-y-4">
          <h2 className="ht-tests-h2 text-xl font-bold text-slate-900 dark:text-white">
            {skill === "reading"
              ? isEn
                ? `Structure of ${titleEn} (${objectiveTest.sections.length} Passages · ${questionCount} Questions)`
                : `Nội dung đề ${titleVi} (${objectiveTest.sections.length} bài đọc · ${questionCount} câu hỏi)`
              : isEn
              ? `Structure of ${titleEn} (${objectiveTest.sections.length} Parts · ${questionCount} Questions)`
              : `Cấu trúc đề ${titleVi} (${objectiveTest.sections.length} phần nghe · ${questionCount} câu hỏi)`}
          </h2>
          <div className={objectiveTest.sections.length === 4 ? "grid gap-4 md:grid-cols-2" : "grid gap-4 md:grid-cols-3"}>
            {objectiveTest.sections.map((sec, idx) => {
              const qNums = sec.questions.map((q) => q.number);
              const startQ = qNums.length ? Math.min(...qNums) : 1;
              const endQ = qNums.length ? Math.max(...qNums) : sec.questions.length;
              const uniqueTypes = Array.from(
                new Set<QuestionType>(sec.questions.map((q) => q.type))
              );
              const heading =
                skill === "reading"
                  ? readingPassageTitle(sec.title || "", idx + 1)
                  : sec.title || `Part ${idx + 1}`;
              const snippet =
                skill === "reading" ? cleanPreviewSnippet(sec.passage, 185) : "";

              return (
                <Card key={sec.id} className="flex flex-col justify-between p-5 space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">
                        {skill === "reading" ? `Passage ${idx + 1}` : `Part ${idx + 1}`}
                      </Badge>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {isEn ? `Q${startQ}–${endQ}` : `Câu ${startQ}–${endQ}`} ({sec.questions.length})
                      </span>
                    </div>
                    <h3 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {heading}
                    </h3>
                    {snippet && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {snippet}
                      </p>
                    )}
                    {sec.questions.length > 0 && (() => {
                      const previewQuestions = sec.questions
                        .map((q) => ({
                          id: q.id,
                          number: q.number,
                          text: cleanPreviewSnippet(q.prompt, 110),
                        }))
                        .filter((q) => q.text.length >= 6)
                        .slice(0, 2);
                      if (previewQuestions.length === 0) return null;
                      return (
                        <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-700 space-y-1 dark:bg-slate-900/70 dark:text-slate-300">
                          <p className="font-semibold text-slate-500 dark:text-slate-400">
                            {isEn ? "Sample questions preview:" : "Xem trước câu hỏi mẫu:"}
                          </p>
                          {previewQuestions.map((q) => (
                            <p key={q.id} className="line-clamp-2 leading-snug">
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">Q{q.number}.</span>{" "}
                              {q.text}
                            </p>
                          ))}
                        </div>
                      );
                    })()}
                    {uniqueTypes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {uniqueTypes.map((t) => (
                          <span
                            key={t}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {getQuestionTypeLabel(t, isEn)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <Link
                    href={
                      idx === 0
                        ? `${pathname}?mode=part&part=1`
                        : `/auth?next=${encodeURIComponent(`${pathname}?mode=part&part=${idx + 1}`)}`
                    }
                    rel="nofollow"
                    prefetch={false}
                    className="inline-flex items-center gap-1 pt-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {idx > 0 && <Lock className="h-3 w-3 shrink-0" />}
                    {idx === 0
                      ? isEn
                        ? `Try ${skill === "reading" ? "Passage 1" : "Part 1"} (No sign-in)`
                        : `Làm thử ${skill === "reading" ? "Passage 1" : "Part 1"} (Không cần đăng nhập)`
                      : isEn
                      ? `Sign in for ${skill === "reading" ? `Passage ${idx + 1}` : `Part ${idx + 1}`}`
                      : `Đăng nhập để luyện ${skill === "reading" ? `Passage ${idx + 1}` : `Part ${idx + 1}`}`}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {writingTest && writingTest.tasks.length > 0 && (
        <section className="space-y-4">
          <h2 className="ht-tests-h2 text-xl font-bold text-slate-900 dark:text-white">
            {isEn
              ? `Full Writing Prompts in ${titleEn} (Task 1 & Task 2)`
              : `Đề bài đầy đủ Task 1 & Task 2 trong ${titleVi}`}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {writingTest.tasks.map((task) => {
              const cleanedParagraphs = task.promptParagraphs
                .map((p) => cleanPlainPrompt(p))
                .filter(Boolean);
              return (
                <Card key={task.partNumber} className="flex flex-col justify-between p-5 space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">Writing Task {task.partNumber}</Badge>
                      <span className="text-xs font-semibold text-slate-500">
                        {task.minWords}+ {isEn ? "words" : "từ"} · {task.recommendedMinutes}{" "}
                        {isEn ? "min" : "phút"}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {task.partNumber === 1
                        ? isEn
                          ? "Task 1 — Visual Data & Report Writing"
                          : "Task 1 — Mô tả biểu đồ / bản đồ / quy trình"
                        : isEn
                        ? "Task 2 — Academic Essay"
                        : "Task 2 — Bài luận học thuật (Essay)"}
                    </h3>
                    {cleanedParagraphs.length > 0 && (
                      <div className="space-y-1.5 rounded-xl bg-slate-50/90 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                        {cleanedParagraphs.map((para, pIdx) => (
                          <p key={pIdx}>{para}</p>
                        ))}
                      </div>
                    )}
                    {task.partNumber === 1 && task.imageUrl && (
                      <figure className="pt-1">
                        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-white">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={task.imageUrl}
                            alt={
                              task.imageAlt ||
                              `${displayTitle} — IELTS Writing Task 1`
                            }
                            width={800}
                            height={450}
                            loading="lazy"
                            decoding="async"
                            className="mx-auto aspect-[16/9] max-h-56 w-full object-contain"
                          />
                        </div>
                      </figure>
                    )}
                  </div>
                  <Link
                    href={
                      task.partNumber === 1
                        ? `${pathname}?part=1`
                        : `/auth?next=${encodeURIComponent(`${pathname}?part=${task.partNumber}`)}`
                    }
                    rel="nofollow"
                    prefetch={false}
                    className="inline-flex items-center gap-1 pt-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {task.partNumber > 1 && <Lock className="h-3 w-3 shrink-0" />}
                    {task.partNumber === 1
                      ? isEn
                        ? "Try Task 1 (No sign-in)"
                        : "Viết thử Task 1 (Không cần đăng nhập)"
                      : isEn
                      ? `Sign in for Task ${task.partNumber}`
                      : `Đăng nhập để viết Task ${task.partNumber}`}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Card>
              );
            })}
          </div>

          {(() => {
            const profile = detectWritingTaskProfile(writingTest.tasks);
            return (
              <Card className="p-5 space-y-3 border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn
                    ? `Prompt-Specific Strategy for ${titleEn}`
                    : `Phân tích dạng đề & chiến thuật riêng cho ${titleVi}`}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/70">
                    <p className="font-bold text-emerald-800 dark:text-emerald-300">
                      {isEn
                        ? `Task 1 Format: ${profile.task1TypeEn}`
                        : `Task 1 — Dạng ${profile.task1TypeVi}`}
                    </p>
                    <p className="mt-1">{isEn ? profile.task1FocusEn : profile.task1FocusVi}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/70">
                    <p className="font-bold text-emerald-800 dark:text-emerald-300">
                      {isEn
                        ? `Task 2 Essay Type: ${profile.task2TypeEn}`
                        : `Task 2 — Dạng ${profile.task2TypeVi}`}
                    </p>
                    <p className="mt-1">{isEn ? profile.task2FocusEn : profile.task2FocusVi}</p>
                  </div>
                </div>
              </Card>
            );
          })()}

          <Card className="p-5 space-y-3 border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isEn
                ? `Band 8.0 Scoring Checklist for ${titleEn}`
                : `Checklist đạt Band 7.5–8.0+ cho đề ${titleVi} (4 tiêu chí chấm điểm)`}
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "1. Task Achievement / Task Response" : "1. Task Achievement / Task Response"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Include a clear Overview highlighting key trends in Task 1 (150+ words) and answer every part of the Task 2 prompt with supported arguments (250+ words)."
                    : "Task 1 (tối thiểu 150 từ) bắt buộc có đoạn Overview nêu xu hướng nổi bật nhất; Task 2 (tối thiểu 250 từ) trả lời trọn vẹn mọi vế câu hỏi với lập luận và ví dụ cụ thể."}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "2. Coherence & Cohesion" : "2. Coherence & Cohesion (Mạch lạc & Liên kết)"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Organise clear 4-paragraph essays with one central idea per body paragraph and natural referencing rather than mechanical linkers."
                    : "Chia bố cục 4 đoạn rõ ràng (Intro – Overview/Body 1 – Body 2 – Conclusion), mỗi đoạn thân bài xoay quanh một luận điểm chính và dùng từ nối tự nhiên."}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "3. Lexical Resource" : "3. Lexical Resource (Từ vựng & Paraphrase)"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Paraphrase prompt keywords accurately using natural academic collocations instead of rare, forced vocabulary."
                    : "Paraphrase khéo léo từ khóa đề bài và dùng collocation học thuật tự nhiên đúng ngữ cảnh, hạn chế lặp từ và tránh nhồi từ hiếm sai sắc thái."}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "4. Grammatical Range & Accuracy" : "4. Grammatical Range & Accuracy (Ngữ pháp)"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Mix complex clauses, passive structures, and concise comparisons while keeping tense, articles, and punctuation error-free."
                    : "Kết hợp linh hoạt câu phức, mệnh đề quan hệ, câu bị động và so sánh số liệu; soát kỹ thì động từ, mạo từ (a/an/the) và hòa hợp chủ–vị trước khi nộp cho Onie chấm."}
                </p>
              </div>
            </div>
          </Card>
        </section>
      )}

      {speakingTest && speakingTest.parts.length > 0 && (
        <section className="space-y-4">
          <h2 className="ht-tests-h2 text-xl font-bold text-slate-900 dark:text-white">
            {isEn
              ? `Full Speaking Questions & Cue Card in ${titleEn} (Parts 1–3)`
              : `Bộ câu hỏi đầy đủ Part 1, Cue Card Part 2 & Part 3 trong ${titleVi}`}
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {speakingTest.parts.map((part) => (
              <Card key={part.partNumber} className="flex flex-col justify-between p-5 space-y-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">Part {part.partNumber}</Badge>
                    <span className="text-xs font-semibold text-slate-500">
                      {part.questions.length} {isEn ? "questions" : "câu hỏi"}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {capitalizeHeading(speakingTopics?.[part.partNumber - 1] || part.topic || `Speaking Part ${part.partNumber}`)}
                  </h3>
                  {part.questions.length > 0 && (
                    <div className="rounded-xl bg-slate-50/90 p-3 text-xs leading-relaxed text-slate-700 space-y-2 dark:bg-slate-900/70 dark:text-slate-300">
                      {part.partNumber === 2 ? (
                        part.questions.map((q) => {
                          const lines = q.promptParagraphs.map(cleanPlainPrompt).filter(Boolean);
                          return (
                            <div key={q.questionNumber} className="space-y-1">
                              {lines.map((line, lIdx) => (
                                <p
                                  key={lIdx}
                                  className={lIdx === 0 ? "font-semibold text-slate-900 dark:text-white" : ""}
                                >
                                  {line}
                                </p>
                              ))}
                            </div>
                          );
                        })
                      ) : (
                        <ol className="list-decimal space-y-1.5 pl-4">
                          {part.questions.map((q) => {
                            const text = cleanPlainPrompt(q.promptParagraphs.join(" "));
                            if (!text) return null;
                            return <li key={q.questionNumber}>{text}</li>;
                          })}
                        </ol>
                      )}
                    </div>
                  )}
                </div>
                <Link
                  href={
                    part.partNumber === 1
                      ? `${pathname}?mode=part&part=1`
                      : `/auth?next=${encodeURIComponent(`${pathname}?mode=part&part=${part.partNumber}`)}`
                  }
                  rel="nofollow"
                  prefetch={false}
                  className="inline-flex items-center gap-1 pt-2 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {part.partNumber > 1 && <Lock className="h-3 w-3 shrink-0" />}
                  {part.partNumber === 1
                    ? isEn
                      ? "Try Part 1 (No sign-in)"
                      : "Luyện thử Part 1 (Không cần đăng nhập)"
                    : isEn
                    ? `Sign in for Part ${part.partNumber}`
                    : `Đăng nhập để luyện Part ${part.partNumber}`}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Card>
            ))}
          </div>

          <Card className="p-5 space-y-3 border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isEn
                ? `How to score Band 7.5–8.0+ on ${titleEn}`
                : `Gợi ý chiến thuật trả lời Band 7.5–8.0+ cho ${titleVi}`}
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "1. Fluency & Coherence" : "1. Fluency & Coherence (Độ trôi chảy)"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Expand Part 1 answers to 2–3 natural sentences, cover every bullet on the Part 2 Cue Card for 1.5–2 minutes, and structure Part 3 with Point → Reason → Example."
                    : "Part 1 trả lời tự nhiên 2–3 câu; Part 2 triển khai đủ các ý Cue Card trong 1,5–2 phút; Part 3 đi theo khung Quan điểm → Lý do → Ví dụ cụ thể."}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                <p className="font-bold text-slate-900 dark:text-white">
                  {isEn ? "2. Pronunciation & IPA Feedback" : "2. Pronunciation & Chấm phát âm IPA"}
                </p>
                <p className="mt-1">
                  {isEn
                    ? "Record directly in the room to receive word-level IPA accuracy, stress/intonation notes, and Band 8+ model answers unlocked right after submission."
                    : "Thu âm trực tiếp trong phòng luyện nói để AI Onie phân tích độ chuẩn phát âm IPA từng từ, ngữ điệu và mở khóa bài mẫu tham khảo Band 8+ ngay sau khi nộp."}
                </p>
              </div>
            </div>
          </Card>
        </section>
      )}

      {practiceGuide?.skill === skill && (
        <section aria-labelledby="practice-guide-heading" className="space-y-2.5 rounded-2xl border border-slate-200 p-5 dark:border-slate-800 sm:p-6">
          <h2 id="practice-guide-heading" className="text-base font-bold text-slate-900 dark:text-white">
            {isEn ? "Practice focus for this test" : "Gợi ý luyện đề này"}
          </h2>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">{practiceGuide.focus[isEn ? "en" : "vi"]}</p>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {practiceGuide.instruction[isEn ? "en" : "vi"]}
          </p>
        </section>
      )}

      {/* Key Platform Highlights */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-3 dark:border-slate-800 dark:bg-slate-900/50">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isEn
            ? `Why practise ${titleEn} on Ôn IELTS?`
            : `Điểm nổi bật khi luyện ${titleVi} trên Ôn IELTS`}
        </h2>
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {skillMeta.featureBullets.map((item) => (
            <li key={item} className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* FAQ Section matching FAQPage JSON-LD */}
      <section className="space-y-3">
        <h2 className="inline-flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
          <HelpCircle className="h-5 w-5 text-emerald-600" />
          {isEn ? "Frequently Asked Questions" : "Câu hỏi thường gặp"}
        </h2>
        <div className="space-y-2.5">
          {faqs.map((faq) => (
            <Card key={faq.question} className="p-4 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{faq.question}</h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">{faq.answer}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Reverse Internal Link to Collection Pillar Blog & Band Calculator */}
      <Card className="border-emerald-200/80 bg-emerald-50/50 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              {isEn ? collectionBlogHub.eyebrowEn : collectionBlogHub.eyebrowVi}
            </p>
            <Link
              href={collectionBlogHub.href}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-emerald-700 hover:underline dark:text-white dark:hover:text-emerald-400"
            >
              <span>{isEn ? collectionBlogHub.labelEn : collectionBlogHub.labelVi}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>
          <Link
            href="/band-calculator"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
          >
            {isEn ? "IELTS Band Calculator" : "Tính điểm Band IELTS"}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>

      {/* Internal Links to Related Tests in Same Collection */}
      {relatedTests.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEn ? "Related IELTS Practice Tests" : "Đề luyện thi IELTS liên quan"}
            </h2>
            <Link
              href={skillMeta.hubHref}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {isEn ? `View all ${skillMeta.label} tests →` : `Xem tất cả đề ${skillMeta.label} →`}
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {relatedTests.map((rel) => (
              <Link
                key={rel.href}
                href={rel.href}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-emerald-400"
              >
                <span className="line-clamp-2">{rel.title}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
