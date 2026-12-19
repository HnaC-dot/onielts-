import React from "react";
import { getLocale } from "next-intl/server";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { HeIeltsQuizClient } from "@/components/he-ielts-quiz-client";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Mini-test 90 giây: Bạn thuộc hệ người ôn IELTS nào?",
    description:
      "Làm nhanh 6 câu hỏi 90 giây miễn phí không cần đăng nhập (bẫy Reading TFNG, nâng cấp Band 8.0 & thói quen học) để khám phá hệ ôn IELTS của bạn và nhận ảnh Story 9:16.",
    pathname: "/he-ielts",
    type: "website",
  });
}

export default async function HeIeltsPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const [locale, resolvedParams] = await Promise.all([getLocale(), searchParams]);
  const isEn = locale === "en";

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-8">
      <div className="text-center space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          {isEn ? "90-Second Free Quiz · No Sign-In" : "Mini-test 90 giây · Không cần đăng nhập"}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? "Which IELTS Learner Archetype Are You?"
            : "Bạn thuộc hệ người ôn IELTS nào?"}
        </h1>
        <p className="mx-auto max-w-xl text-sm sm:text-base text-slate-600 dark:text-slate-400">
          {isEn
            ? "Answer 6 quick questions (2 Reading TFNG traps, 2 Band 8.0 upgrades, 2 real study habits) to reveal your archetype and get a shareable 9:16 Story card."
            : "Trả lời nhanh 6 câu (2 bẫy Reading TFNG, 2 câu nâng Band 8.0, 2 thói quen học) để Onie bắt mạch điểm mù và tặng thẻ Story 9:16 siêu chất."}
        </p>
      </div>

      <HeIeltsQuizClient invitedByPersona={resolvedParams.ref ?? null} />
    </div>
  );
}
