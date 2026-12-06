import React from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getIeltsTestBySlug } from "@/lib/db";
import { getWritingTestBySlug, getWritingTestCatalog } from "@/lib/writing-catalog";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { buildExamReturnPath, requireExamAuth } from "@/lib/exam-auth";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { WritingTestWorkspace } from "@/components/writing/WritingTestWorkspace";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [test, rawRow] = await Promise.all([
    getWritingTestBySlug(slug),
    getIeltsTestBySlug(slug, false),
  ]);
  if (!test) notFound();

  const task1 = test.tasks[0];

  return buildPublicPageMetadata({
    title: `${test.title} — Đề IELTS Writing Task 1 & 2, Chấm AI`,
    description:
      rawRow?.description_vi ||
      `Làm bài ${test.title} (${test.source}) với đủ Task 1, Task 2, ảnh biểu đồ gốc và chấm điểm IELTS Writing AI chi tiết 4 tiêu chí.`,
    pathname: `/writing/${test.slug}`,
    imageUrl: task1?.imageUrl ?? undefined,
    imageAlt: task1?.imageAlt ?? undefined,
    seoMeta: rawRow?.seo_meta,
    keywords: [
      test.title,
      `${test.title} Task 1`,
      `${test.title} Task 2`,
      test.source,
      "luyện thi IELTS Writing",
      "chấm bài IELTS Writing AI",
    ],
    type: "website",
  });
}

export default async function WritingTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ part?: string; start?: string }>;
}) {
  const [{ slug }, query, locale, authState] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getAuthState(),
  ]);
  const [test, rawRow] = await Promise.all([
    getWritingTestBySlug(slug),
    getIeltsTestBySlug(slug, false),
  ]);
  if (!test) notFound();

  const isEn = locale === "en";
  const initialPart: 1 | 2 = query.part === "2" ? 2 : 1;
  const returnPath = buildExamReturnPath(`/writing/${test.slug}`, {
    part: query.part === "2" ? "2" : undefined,
  });

  if (!authState.user) {
    if (query.part || query.start) {
      await requireExamAuth(returnPath);
    }
    const catalog = await getWritingTestCatalog().catch(() => []);
    const related = catalog
      .filter((t) => t.slug !== test.slug)
      .sort((a, b) => (a.source === test.source ? 0 : 1) - (b.source === test.source ? 0 : 1))
      .slice(0, 6)
      .map((t) => ({
        slug: t.slug,
        title: t.title,
        href: `/writing/${t.slug}`,
        skillLabel: "writing",
      }));

    return (
      <ExamSeoLandingGate
        skill="writing"
        slug={test.slug}
        titleVi={rawRow?.title_vi || test.title}
        titleEn={rawRow?.title_en || test.title}
        descriptionVi={
          rawRow?.seo_meta?.metaDescription ||
          rawRow?.description_vi ||
          `Luyện ${test.title} (${test.source}) đầy đủ Task 1 & Task 2 trên giao diện máy tính chuẩn CBT kèm chấm điểm AI 4 tiêu chí.`
        }
        descriptionEn={
          rawRow?.description_en ||
          `Practice ${test.title} (${test.source}) Task 1 & Task 2 on a computer-delivered interface with instant 4-criteria AI Band scoring.`
        }
        module={test.module}
        durationMinutes={test.durationMinutes}
        questionCount={test.tasks.length}
        pathname={`/writing/${test.slug}`}
        loginHref={`/auth?next=${encodeURIComponent(returnPath)}`}
        updatedAt={rawRow?.updated_at || test.createdAt}
        keywords={[
          ...(rawRow?.seo_meta?.primaryKeyword ? [rawRow.seo_meta.primaryKeyword] : []),
          ...(rawRow?.seo_meta?.secondaryKeywords ?? []),
        ]}
        isEn={isEn}
        writingTest={test}
        relatedTests={related}
      />
    );
  }

  return <WritingTestWorkspace test={test} initialPart={initialPart} />;
}
