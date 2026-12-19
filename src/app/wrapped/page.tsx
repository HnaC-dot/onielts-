import React from "react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getMonthlyWrappedForUser } from "@/lib/wrapped-server";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { WrappedClient } from "@/components/wrapped-client";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "IELTS Wrapped hàng tháng — Tổng kết hành trình cùng Onie",
    description:
      "Xem lại tổng số bài luyện IELTS, khung giờ học vàng, kỹ năng mạnh nhất, từ vựng cứng đầu nhất tháng và tải thẻ Story 9:16.",
    pathname: "/wrapped",
    type: "website",
    noindex: true,
  });
}

export default async function WrappedPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const [locale, user, params] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    searchParams,
  ]);
  const isEn = locale === "en";
  const wrappedData = await getMonthlyWrappedForUser(
    user?.id ?? null,
    params.month ?? null
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? `IELTS Wrapped · ${wrappedData.monthLabelEn}`
            : `IELTS Wrapped · ${wrappedData.monthLabelVi}`}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "Your monthly IELTS highlights in 4 vertical Story slides."
            : "Nhìn lại hành trình cày IELTS trong tháng qua 4 slide Story dọc 9:16."}
        </p>
      </div>

      <WrappedClient
        data={wrappedData}
        isAuthenticated={Boolean(user)}
        userName={user?.full_name || null}
      />
    </div>
  );
}
