import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getPublishedPublicFeatures } from "@/lib/cms-appearance";
import { getCurrentUser } from "@/lib/auth";
import {
  getUserProgressHistory,
  getUserProgressSummary,
} from "@/lib/progress-analytics";
import { getUserStudyPlan } from "@/lib/study-plan-server";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { ProgressDashboardClient } from "@/components/progress-dashboard-client";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Tiến độ học tập & Phân tích lỗi sai IELTS",
    description:
      "Theo dõi mục tiêu Band, biểu đồ điểm theo thời gian, phân tích dạng câu hay sai, lịch sử làm đề, chuỗi ngày học và gợi ý bài luyện cá nhân.",
    pathname: "/progress",
    type: "website",
    noindex: true,
  });
}

export default async function ProgressPage() {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  const isEn = locale === "en";

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Card className="p-8 space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Sign in to track your IELTS progress"
              : "Đăng nhập để xem Tiến độ học tập của bạn"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Your test history, question-type analytics, flashcards, and study streak are stored privately in your account."
              : "Lịch sử làm đề, phân tích lỗi sai theo dạng câu hỏi, thẻ Flashcard và chuỗi ngày học được lưu riêng tư trong tài khoản của bạn."}
          </p>
          <Link
            href="/auth?next=/progress"
            className={buttonVariants({ className: "min-h-11 w-full sm:w-auto whitespace-normal" })}
          >
            {isEn ? "Sign in" : "Đăng nhập ngay"}
          </Link>
        </Card>
      </div>
    );
  }

  const [initialSummary, initialHistory, features] = await Promise.all([
    getUserProgressSummary(user),
    getUserProgressHistory(user.id, { skill: "all", page: 1, pageSize: 10 }),
    getPublishedPublicFeatures(),
  ]);
  const initialStudyPlan = await getUserStudyPlan(user, initialSummary).catch(
    () => null
  );

  return (
    <ProgressDashboardClient
      ownerId={user.id}
      userName={user.full_name || user.email}
      locale={locale}
      initialSummary={initialSummary}
      initialHistory={initialHistory}
      initialStudyPlan={initialStudyPlan}
      showCourseProgress={features.courses}
    />
  );
}
