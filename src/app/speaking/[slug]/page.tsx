import React, { cache } from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getAuthState } from "@/lib/auth";
import { getIeltsTestBySlug, getIeltsTestSummaries } from "@/lib/db";
import { SPEAKING_PILOT_SLUG } from "@/lib/speaking-pilot";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { buildExamReturnPath, requireExamAuth } from "@/lib/exam-auth";
import { toSpeakingTest } from "@/lib/speaking-catalog";
import { buildSpeakingFaqs } from "@/lib/speaking-seo";
import { getTestSource } from "@/lib/test-sources";
import type { SpeakingPartNumber } from "@/lib/speaking.types";
import { ExamSeoLandingGate } from "@/components/exam/exam-seo-landing-gate";
import { SpeakingTestWorkspace } from "@/components/speaking/SpeakingTestWorkspace";

const getPublishedSpeakingRow = cache((slug: string) => getIeltsTestBySlug(slug, false));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [rawRow, locale] = await Promise.all([
    getPublishedSpeakingRow(slug),
    getLocale(),
  ]);
  const test = rawRow?.is_published ? toSpeakingTest(rawRow) : null;
  if (!test) notFound();

  const topics = test.parts
    .map((p) => p.topic)
    .filter((t): t is string => Boolean(t));
  const isEn = locale === "en";
  const descriptionEn = rawRow?.seo_meta?.speaking?.metaDescriptionEn;
  const metadata = await buildPublicPageMetadata({
    title: `${test.title} — Đề IELTS Speaking Part 1–3, Onie chấm bài`,
    description:
      slug === SPEAKING_PILOT_SLUG
        ? `Luyện ${test.title} đầy đủ ba Part với giọng đọc Anh-Anh và phản hồi về cách diễn đạt khi nộp bài.`
        : rawRow?.description_vi ||
          `Luyện thi ${test.title} (${test.source}) đầy đủ Part 1–3${topics.length ? ` (${topics.join(", ")})` : ""}: nghe câu hỏi giám khảo, thu âm trực tiếp và chấm phát âm với Onie.`,
    pathname: `/speaking/${test.slug}`,
    seoMeta: isEn && descriptionEn
      ? { ...rawRow?.seo_meta, metaDescription: descriptionEn, ogDescription: descriptionEn }
      : rawRow?.seo_meta,
    keywords: [
      test.title,
      ...topics,
      test.source,
      "đề thi IELTS Speaking",
      "luyện nói IELTS với Onie",
    ],
    type: "website",
  });
  if (isEn && descriptionEn && metadata.openGraph) {
    metadata.openGraph = { ...metadata.openGraph, locale: "en_US", alternateLocale: ["vi_VN"] };
  }
  return metadata;
}

function parsePracticePart(mode?: string, part?: string): SpeakingPartNumber | null {
  if (part === "1") return 1;
  if (part === "2") return 2;
  if (part === "3") return 3;
  if (mode === "part") return 1;
  return null;
}

export default async function SpeakingTestPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mode?: string; part?: string; start?: string }>;
}) {
  const [{ slug }, query, locale, authState] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getAuthState(),
  ]);
  const rawRow = await getPublishedSpeakingRow(slug);
  const test = rawRow?.is_published ? toSpeakingTest(rawRow) : null;
  if (!test) notFound();

  const isEn = locale === "en";
  const initialPracticePart = parsePracticePart(query.mode, query.part);
  const returnPath = buildExamReturnPath(`/speaking/${test.slug}`, {
    mode: query.mode,
    part: query.part,
  });

  const allPublished = await getIeltsTestSummaries(false).catch(() => []);
  const thisSource = rawRow ? getTestSource(rawRow) : undefined;
  const related = allPublished
    .filter((t) => t.slug !== test.slug && t.skill === "speaking" && (t.speakingExam || t.speakingSource))
    .sort((a, b) => {
      const aSame = thisSource && getTestSource(a) === thisSource ? 0 : 1;
      const bSame = thisSource && getTestSource(b) === thisSource ? 0 : 1;
      return aSame - bSame;
    })
    .slice(0, 6)
    .map((t) => ({
      slug: t.slug,
      title: isEn ? t.title_en : t.title_vi,
      href: `/speaking/${t.slug}`,
      skillLabel: "speaking",
    }));

  if (!authState.user) {
    if (query.mode === "part" && query.part === "1" && !query.start) {
      return (
        <SpeakingTestWorkspace
          draftOwnerId="guest"
          isAuthenticated={false}
          key={`guest-${test.slug}-1`}
          test={test}
          initialPracticePart={1}
          pilotFeedbackEnabled={false}
          relatedTests={related}
        />
      );
    }
    if (query.mode || query.part || query.start) {
      await requireExamAuth(returnPath);
    }

    return (
      <ExamSeoLandingGate
        skill="speaking"
        slug={test.slug}
        titleVi={rawRow?.title_vi || test.title}
        titleEn={rawRow?.title_en || test.title}
        descriptionVi={
          rawRow?.seo_meta?.metaDescription ||
          rawRow?.description_vi ||
          `Luyện thi ${test.title} (${test.source}) đầy đủ Part 1, Part 2 Cue Card và Part 3 với giọng đọc giám khảo Anh–Anh và chấm điểm Speaking với Onie.`
        }
        descriptionEn={
          rawRow?.seo_meta?.speaking?.metaDescriptionEn ||
          rawRow?.description_en ||
          `Practice ${test.title} (${test.source}) Parts 1–3 with examiner audio, live recording, and Onie Band evaluation.`
        }
        module="academic"
        durationMinutes={14}
        questionCount={test.parts.length}
        pathname={`/speaking/${test.slug}`}
        loginHref={`/auth?next=${encodeURIComponent(returnPath)}`}
        updatedAt={rawRow?.updated_at || test.createdAt}
        keywords={[
          ...(rawRow?.seo_meta?.primaryKeyword ? [rawRow.seo_meta.primaryKeyword] : []),
          ...(rawRow?.seo_meta?.secondaryKeywords ?? []),
          ...test.parts.map((p) => p.topic).filter((t): t is string => Boolean(t)),
        ]}
        isEn={isEn}
        speakingTest={test}
        speakingTopics={isEn ? rawRow?.seo_meta?.speaking?.topicsEn : rawRow?.seo_meta?.speaking?.topicsVi}
        faqItems={buildSpeakingFaqs(test, rawRow?.seo_meta, isEn)}
        relatedTests={related}
      />
    );
  }

  return (
    <SpeakingTestWorkspace
      draftOwnerId={authState.user.id}
      key={`${authState.user.id}-${test.slug}-${initialPracticePart ?? "full"}`}
      test={test}
      initialPracticePart={initialPracticePart}
      pilotFeedbackEnabled={false}
      relatedTests={related}
    />
  );
}
