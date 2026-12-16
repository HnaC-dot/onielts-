import React from "react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getIeltsTestSummaries } from "@/lib/db";
import {
  getUserCompletedTestsMap,
  getUserProgressSummary,
} from "@/lib/progress-analytics";
import { buildFullMockBundles, buildPredictedTrf } from "@/lib/mock-trf";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getVietnamDateString } from "@/lib/utils";
import { MockTestClient } from "@/components/mock-test-client";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Thi thử IELTS 4 Kỹ năng & Phiếu điểm dự kiến TRF",
    description:
      "Luyện trọn bộ Mock Test IELTS 4 kỹ năng Listening, Reading, Writing, Speaking theo chuẩn đề thi máy tính và xuất Phiếu điểm dự kiến (Predicted IELTS TRF PDF).",
    pathname: "/mock-test",
    type: "website",
  });
}

export default async function MockTestPage() {
  const [locale, user, tests] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    getIeltsTestSummaries(false),
  ]);
  const isEn = locale === "en";

  const [completedMap, progressSummary] = user
    ? await Promise.all([
        getUserCompletedTestsMap(user.id).catch(() => ({})),
        getUserProgressSummary(user).catch(() => null),
      ])
    : [{}, null];

  const bundles = buildFullMockBundles(tests, completedMap);
  const overallTrf = buildPredictedTrf({
    learnerName:
      user?.full_name ||
      user?.email ||
      (isEn ? "IELTS Candidate" : "Học viên Ôn IELTS"),
    issuedDate: getVietnamDateString(),
    targetBand: Number(user?.target_band || 6.5),
    bands: {
      listening: progressSummary?.estimatedBands.listening ?? null,
      reading: progressSummary?.estimatedBands.reading ?? null,
      writing: progressSummary?.estimatedBands.writing ?? null,
      speaking: progressSummary?.estimatedBands.speaking ?? null,
    },
  });

  return (
    <MockTestClient
      isEn={isEn}
      isAuthenticated={Boolean(user)}
      bundles={bundles}
      overallTrf={overallTrf}
    />
  );
}
