import React from "react";
import { getLocale } from "next-intl/server";
import { getWritingExercises } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { WritingExercisesClient } from "@/components/writing-exercises-client";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const exercises = await getWritingExercises(false);
  const totalSentences = exercises.reduce((sum, e) => sum + e.sentences.length, 0);
  const meta = await buildPublicPageMetadata({
    title: "Bài tập nâng cấp câu viết IELTS (Band 5.5 → 8.0+)",
    description:
      exercises.length > 0
        ? `${exercises.length} bộ bài tập nâng cấp câu viết học thuật (${totalSentences} câu thực hành) kèm gợi ý từ vựng, câu mẫu Band 8+ và chấm điểm với Onie.`
        : "Bài tập nâng cấp câu viết học thuật IELTS kèm gợi ý từ vựng, câu mẫu Band 8+ và chấm điểm với Onie.",
    pathname: "/writing/exercises",
    type: "website",
  });
  return exercises.length === 0 ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export default async function WritingExercisesPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const [locale, params, exercises] = await Promise.all([
    getLocale(),
    searchParams,
    getWritingExercises(),
  ]);
  const isEn = locale === "en";

  return (
    <PublicPageShell width="medium" pattern="workspace">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: "Writing", href: "/writing" },
          { label: isEn ? "Sentence Upgrades" : "Nâng cấp câu viết" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "Writing Improvement Exercises" : "Bài tập nâng cấp câu viết IELTS"}
        description={
          isEn
            ? "Transform plain Band 5.5 sentences into polished Band 8.0+ academic expressions step by step."
            : "Luyện biến đổi từng câu viết đơn giản từ Band 5.5 lên Band 8.0+ với phân tích lỗi và gợi ý từ Onie."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      <WritingExercisesClient exercises={exercises} initialSlug={params.slug} />
    </PublicPageShell>
  );
}
