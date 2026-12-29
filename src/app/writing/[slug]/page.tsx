import React, { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getIeltsTestBySlug, getIeltsTestSummaries } from "@/lib/db";
import { toPublishedWritingTest } from "@/lib/writing-catalog";
import { getTestSource } from "@/lib/test-sources";
import { buildWritingTestSeoCopy, detectWritingTaskProfile } from "@/lib/seo-clusters";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { buildExamReturnPath, requireExamAuth } from "@/lib/exam-auth";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { WritingTestWorkspace } from "@/components/writing/WritingTestWorkspace";

const getPublishedWritingRow = cache((slug: string) => getIeltsTestBySlug(slug, false));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const rawRow = await getPublishedWritingRow(slug);
  const fullTest = toPublishedWritingTest(rawRow);
  if (!fullTest) notFound();
  // MASTER-107: Never leak internal Task 1 chart `imageDescription` (AI grading reference) to pre-submit client HTML/props
  const test = {
    ...fullTest,
    tasks: [
      { ...fullTest.tasks[0], imageDescription: undefined },
      { ...fullTest.tasks[1], imageDescription: undefined },
    ] as typeof fullTest.tasks,
  };

  const task1 = test.tasks[0];
  const profile = detectWritingTaskProfile(test.tasks);
  const seoCopy = buildWritingTestSeoCopy({
    title: test.title,
    source: test.source,
    descriptionVi: rawRow?.description_vi,
    task1TypeVi: profile.task1TypeVi,
    task2TypeVi: profile.task2TypeVi,
  });

  return buildPublicPageMetadata({
    title: seoCopy.title,
    description: seoCopy.description,
    pathname: `/writing/${test.slug}`,
    imageUrl: task1?.imageUrl ?? undefined,
    imageAlt: task1?.imageAlt ?? undefined,
    seoMeta: rawRow?.seo_meta,
    keywords: seoCopy.keywords,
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
  const [rawRow, allPublished] = await Promise.all([
    getPublishedWritingRow(slug),
    getIeltsTestSummaries(false).catch(() => []),
  ]);
  const fullTest = toPublishedWritingTest(rawRow);
  if (!fullTest) notFound();
  // MASTER-107: Never leak internal Task 1 chart `imageDescription` (AI grading reference) to pre-submit client HTML/props
  const test = {
    ...fullTest,
    tasks: [
      { ...fullTest.tasks[0], imageDescription: undefined },
      { ...fullTest.tasks[1], imageDescription: undefined },
    ] as typeof fullTest.tasks,
  };

  const isEn = locale === "en";
  const practicePart: 1 | 2 | null =
    query.part === "1" ? 1 : query.part === "2" ? 2 : null;
  const initialPart: 1 | 2 = practicePart ?? 1;
  const returnPath = buildExamReturnPath(`/writing/${test.slug}`, {
    part: query.part === "1" || query.part === "2" ? query.part : undefined,
  });

  const thisSource = rawRow ? getTestSource(rawRow) : undefined;
  const related = allPublished
    .filter((t) => t.slug !== test.slug && t.skill === "writing" && (t.writingExam || t.writingSource))
    .sort((a, b) => {
      const aSame = thisSource && getTestSource(a) === thisSource ? 0 : 1;
      const bSame = thisSource && getTestSource(b) === thisSource ? 0 : 1;
      return aSame - bSame;
    })
    .slice(0, 6)
    .map((t) => ({
      slug: t.slug,
      title: isEn ? t.title_en : t.title_vi,
      href: `/writing/${t.slug}`,
      skillLabel: "writing",
    }));

  if (!authState.user) {
    if (query.part === "1" && !query.start) {
      return (
        <WritingTestWorkspace
          key={`guest-${test.slug}-1`}
          draftOwnerId="guest"
          isAuthenticated={false}
          test={test}
          initialPart={1}
          practicePart={1}
          relatedTests={related}
        />
      );
    }
    if (query.part || query.start) {
      await requireExamAuth(returnPath);
    }

    return (
      <ExamSeoLandingGate
        skill="writing"
        slug={test.slug}
        titleVi={rawRow?.title_vi || test.title}
        titleEn={rawRow?.title_en || test.title}
        descriptionVi={
          rawRow?.seo_meta?.metaDescription ||
          rawRow?.description_vi ||
          `Luyện ${test.title} (${test.source}) đầy đủ Task 1 & Task 2 trên giao diện máy tính chuẩn CBT kèm chấm điểm với Onie theo 4 tiêu chí.`
        }
        descriptionEn={
          rawRow?.description_en ||
          `Practice ${test.title} (${test.source}) Task 1 & Task 2 on a computer-delivered interface with instant 4-criteria Onie Band scoring.`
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

  return (
    <WritingTestWorkspace
      key={`${authState.user.id}-${practicePart ?? "full"}`}
      draftOwnerId={authState.user.id}
      test={test}
      initialPart={initialPart}
      practicePart={practicePart}
      relatedTests={related}
    />
  );
}
