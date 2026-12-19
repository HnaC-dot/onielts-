import { onieFeatureText } from "@/lib/onie-copy";
import { toSpeakingTest } from "@/lib/speaking-catalog";
import React from "react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ArrowRight, Eye, Mic, PenTool } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { buildExamReturnPath, requireExamAuth } from "@/lib/exam-auth";
import { getIeltsTestBySlug, getIeltsTestSummaries } from "@/lib/db";
import { getUserAttemptForExamRoom } from "@/lib/progress-analytics";
import { parsePracticeModeQuery } from "@/lib/exam-session";
import { sanitizeTestForClient } from "@/lib/test-grader";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { extractNamedReadingPassages } from "@/lib/seo-clusters";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { getTestSource } from "@/lib/test-sources";
import { buildListeningDictation } from "@/lib/listening/dictation";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import {
  LegacyExamAnnotationSurface,
  ListeningDictationRoom,
  ObjectiveTestRoom,
  SpeakingPreviewRoom,
  WritingPreviewPrompts,
} from "@/components/exam/test-room-workspaces";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const test = await getIeltsTestBySlug(slug, false);
  if (!test) return { robots: { index: false, follow: false } };
  const actualQ =
    test.skill === "reading" || test.skill === "listening"
      ? test.sections.reduce((sum, s) => sum + s.questions.length, 0) || test.questionCount
      : test.questionCount;
  const namedPassages =
    test.skill === "reading" ? extractNamedReadingPassages(test.sections) : [];
  const fallbackDesc =
    test.skill === "reading" && namedPassages.length > 0
      ? `Luyện đề ${test.title_vi} (${actualQ} câu, ${test.duration_minutes} phút): ${namedPassages.join(", ")}. Có đáp án chuẩn, chấm Band tự động & giải thích chi tiết Việt–Anh.`
      : `Luyện đề thi IELTS ${test.skill.toUpperCase()} (${test.module === "academic" ? "Academic" : "General"}) ${actualQ} câu, ${test.duration_minutes} phút tự chấm điểm trên Ôn IELTS.`;
  return buildPublicPageMetadata({
    title: test.title_vi,
    description: onieFeatureText(test.description_vi) || fallbackDesc,
    pathname: `/tests/${test.slug}`,
    seoMeta: test.seo_meta,
    keywords:
      test.skill === "reading"
        ? [
            ...namedPassages,
            ...namedPassages.slice(0, 2).map((p) => `${p} reading answers`),
          ]
        : undefined,
    type: "website",
  });
}

export default async function TestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    preview?: string;
    mode?: string;
    part?: string;
    group?: string;
    start?: string;
    attemptId?: string;
  }>;
}) {
  const [{ slug }, query, locale, authState] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getAuthState(),
  ]);
  const isEn = locale === "en";
  const isAuthenticated = Boolean(authState.user);

  const allowPreview = Boolean(
    query.preview === "1" &&
      authState.user &&
      isStaffRole(authState.user.role) &&
      !authState.user.is_locked
  );

  const test = await getIeltsTestBySlug(slug, allowPreview);
  if (!test) notFound();

  const isDraftPreview = allowPreview && !test.is_published;
  const speakingExam = toSpeakingTest(test);
  const partQuery = new URLSearchParams();
  if (typeof query.part === "string" && /^[1-4]$/.test(query.part)) partQuery.set("part", query.part);
  const partSuffix = partQuery.size ? `?${partQuery}` : "";
  if (speakingExam && !isDraftPreview) permanentRedirect(`/speaking/${test.slug}${partSuffix}`);
  if (test.writingExam && !isDraftPreview) permanentRedirect(`/writing/${test.slug}${partSuffix}`);

  const loadRelatedTests = async () => {
    const allPublished = await getIeltsTestSummaries(false).catch(() => []);
    const thisSource = getTestSource(test);
    return allPublished
      .filter((t) => t.slug !== test.slug && t.skill === test.skill)
      .sort((a, b) => {
        const aSame = getTestSource(a) === thisSource ? 0 : 1;
        const bSame = getTestSource(b) === thisSource ? 0 : 1;
        return aSame - bSame;
      })
      .slice(0, 6)
      .map((t) => ({
        slug: t.slug,
        title: isEn ? t.title_en : t.title_vi,
        href:
          t.skill === "writing" && (t.writingExam || t.writingSource)
            ? `/writing/${t.slug}`
            : t.skill === "speaking" && (t.speakingExam || t.speakingSource)
            ? `/speaking/${t.slug}`
            : `/tests/${t.slug}`,
        skillLabel: t.skill,
      }));
  };

  const previewResolvedMode =
    test.skill === "reading" || test.skill === "listening"
      ? parsePracticeModeQuery(query, test)
      : null;
  const isGuestPart1Trial = Boolean(
    !allowPreview &&
      !isAuthenticated &&
      previewResolvedMode &&
      ((test.skill === "reading" &&
        query.mode === "part" &&
        previewResolvedMode.sectionIdx === 0 &&
        (!query.part || query.part === "1") &&
        !query.group) ||
        (test.skill === "listening" &&
          (query.mode === "part" || query.mode === "group") &&
          previewResolvedMode.sectionIdx === 0 &&
          (!query.part || query.part === "1")))
  );

  if (!allowPreview && !isAuthenticated && !isGuestPart1Trial) {
    const returnPath = buildExamReturnPath(`/tests/${test.slug}`, {
      mode: query.mode,
      part: query.part,
      group: query.group,
    });
    const hasExplicitExamAction = Boolean(
      query.mode || query.part || query.group || query.start
    );
    if (hasExplicitExamAction) {
      await requireExamAuth(returnPath);
    }

    const safeTest = sanitizeTestForClient(test);

    const actualQ =
      safeTest.sections.reduce((sum, s) => sum + s.questions.length, 0) ||
      safeTest.questionCount;
    const kw = [
      ...(test.seo_meta?.primaryKeyword ? [test.seo_meta.primaryKeyword] : []),
      ...(test.seo_meta?.secondaryKeywords ?? []),
      ...safeTest.sections.map((s) => s.title).filter(Boolean),
    ];

    const related = await loadRelatedTests();
    return (
      <ExamSeoLandingGate
        skill={test.skill}
        slug={test.slug}
        titleVi={test.title_vi}
        titleEn={test.title_en}
        descriptionVi={onieFeatureText(test.seo_meta?.metaDescription || test.description_vi)}
        descriptionEn={onieFeatureText(test.description_en || test.seo_meta?.metaDescription || test.description_vi)}
        module={test.module}
        durationMinutes={test.duration_minutes}
        questionCount={actualQ}
        pathname={`/tests/${test.slug}`}
        loginHref={`/auth?next=${encodeURIComponent(returnPath)}`}
        updatedAt={test.updated_at || test.created_at}
        keywords={kw}
        isEn={isEn}
        objectiveTest={safeTest}
        relatedTests={related}
      />
    );
  }
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: "Kho đề thi IELTS", pathname: "/tests" },
    ...(test.skill === "reading" ? [{ name: "IELTS Reading", pathname: READING_TESTS_HUB }] : []),
    ...(test.skill === "listening" ? [{ name: "IELTS Listening", pathname: LISTENING_TESTS_HUB }] : []),
    { name: test.title_vi, pathname: `/tests/${test.slug}` },
  ]);

  if (test.skill === "reading" || test.skill === "listening") {
    // Strip answer keys & explanations before sending to the browser
    const resolvedMode = parsePracticeModeQuery(query, test);
    const actualQ =
      test.sections.reduce((sum, s) => sum + s.questions.length, 0) ||
      test.questionCount;
    const isPublishedListening = test.skill === "listening" && test.is_published;
    const hasSyncedTranscript =
      isPublishedListening &&
      test.sections.some((s) => Boolean(s.audioUrl && s.transcript?.length));
    const dictation = hasSyncedTranscript ? buildListeningDictation(test) : null;
    const hasListeningDictation = Boolean(
      dictation && Object.keys(dictation.key).length > 0
    );

    if (query.mode === "dictation" && hasListeningDictation) {
      return (
        <ListeningDictationRoom
          key={authState.user?.id ?? "guest"}
          title={isEn ? test.title_en : test.title_vi}
          slug={test.slug}
          parts={dictation?.parts ?? []}
          initialPart={resolvedMode.sectionIdx}
          questionCount={actualQ}
          draftOwnerId={authState.user?.id}
          isEn={isEn}
        />
      );
    }
    const [safeTest, related, initialReviewAttempt] = await Promise.all([
      Promise.resolve(sanitizeTestForClient(test)),
      loadRelatedTests(),
      isAuthenticated && authState.user && query.attemptId && !isDraftPreview
        ? getUserAttemptForExamRoom(authState.user.id, query.attemptId, test).catch(() => null)
        : Promise.resolve(null),
    ]);
    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
        />
        {isDraftPreview && (
          <div className="mx-auto max-w-[1440px] px-4 pt-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="h-4 w-4" />
                Chế độ Xem trước đề Nháp — Học viên chưa thấy đề này.
              </span>
              <Link href={`/admin/tests/${test.id}`} className="underline">
                Quay lại trình tạo đề
              </Link>
            </div>
          </div>
        )}
        <ObjectiveTestRoom
          key={authState.user?.id ?? "guest"}
          test={safeTest}
          initialPracticeMode={resolvedMode.practiceMode}
          initialSectionIdx={resolvedMode.sectionIdx}
          initialGroupId={resolvedMode.groupId}
          isAuthenticated={isAuthenticated}
          draftOwnerId={authState.user?.id}
          hasListeningDictation={hasListeningDictation}
          initialReviewAttempt={initialReviewAttempt ?? undefined}
          relatedTests={related}
        />
      </>
    );
  }

  // Writing or Speaking structured test prompt view linking directly to AI Scorers
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {isDraftPreview && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-4 w-4" />
            Chế độ Xem trước đề Nháp — Học viên chưa thấy đề này.
          </span>
          <Link href={`/admin/tests/${test.id}`} className="underline">
            Quay lại trình tạo đề
          </Link>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Badge>{test.skill.toUpperCase()}</Badge>
        <Badge variant="secondary">{test.module === "academic" ? "Academic" : "General"}</Badge>
      </div>
      <h1 className="ht-tests-h1 text-3xl font-bold text-slate-900 dark:text-white">
        {isEn ? test.title_en : test.title_vi}
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {onieFeatureText(isEn ? test.description_en : test.description_vi)}
      </p>

      {test.writingExam && (
        <WritingPreviewPrompts exam={test.writingExam} slug={test.slug} title={test.title_en || test.title_vi} isEn={isEn} />
      )}

      {!test.writingExam && test.writingPrompt && (
        <Card className="p-6 space-y-4">
          <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
            Official Practice Prompt ({test.writingPrompt.minWords}+ words)
          </p>
          <LegacyExamAnnotationSurface contextId={`writing:${test.slug}:prompt`} source={isEn ? test.title_en : test.title_vi}>
            <p className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-900 dark:bg-slate-950 dark:text-slate-100">
            {test.writingPrompt.prompt}
            </p>
          </LegacyExamAnnotationSurface>
          <Link
            href="/writing"
            className={buttonVariants({
              size: "lg",
              className: "h-auto min-h-12 max-w-full whitespace-normal py-2.5 text-center",
            })}
          >
            <PenTool className="h-4 w-4 shrink-0" />
            <span>{isEn ? "Open in Onie Writing Checker" : "Mở trong phòng chấm Writing với Onie"}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        </Card>
      )}

      {speakingExam && authState.user && <SpeakingPreviewRoom draftOwnerId={authState.user.id} test={speakingExam} />}

      {!speakingExam && test.speakingPrompts && (
        <div className="space-y-4">
          <LegacyExamAnnotationSurface contextId={`speaking:${test.slug}:part1`} source={`${test.title_en} · Part 1`}>
            <Card className="p-6 space-y-2">
            <h2 className="ht-tests-h2 text-base font-bold">Part 1 — Introduction &amp; Interview</h2>
            <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
              {test.speakingPrompts.part1.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
            </Card>
          </LegacyExamAnnotationSurface>
          <LegacyExamAnnotationSurface contextId={`speaking:${test.slug}:part2`} source={`${test.title_en} · Part 2`}>
            <Card className="p-6 space-y-2 border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/30">
            <h2 className="ht-tests-h2 text-base font-bold">Part 2 — Cue Card</h2>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {test.speakingPrompts.part2.topic}
            </p>
            <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
              {test.speakingPrompts.part2.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
            </Card>
          </LegacyExamAnnotationSurface>
          <LegacyExamAnnotationSurface contextId={`speaking:${test.slug}:part3`} source={`${test.title_en} · Part 3`}>
            <Card className="p-6 space-y-2">
            <h2 className="ht-tests-h2 text-base font-bold">Part 3 — Follow-up Discussion</h2>
            <ul className="list-disc pl-5 text-sm text-slate-700 dark:text-slate-300 space-y-1">
              {test.speakingPrompts.part3.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
            </Card>
          </LegacyExamAnnotationSurface>
          <Link
            href="/speaking"
            className={buttonVariants({
              size: "lg",
              className: "h-auto min-h-12 max-w-full whitespace-normal py-2.5 text-center",
            })}
          >
            <Mic className="h-4 w-4 shrink-0" />
            <span>{isEn ? "Record & Score in Onie Speaking Checker" : "Ghi âm & Chấm điểm Speaking với Onie"}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        </div>
      )}
    </div>
  );
}
