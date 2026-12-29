import { catalogMetadata, catalogSelection } from "@/lib/catalog-seo";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import {
  buildBreadcrumbJsonLd,
  buildCollectionItemListJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { getCatalogCards } from "@/lib/catalog-cards";
import { CatalogPagination } from "@/components/exam/catalog-pagination";
import { speakingStudyGuideHref } from "@/lib/practice-guides";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import {
  PublicBreadcrumb,
  PublicFilterPill,
  PublicPageHeader,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";
import {
  UnifiedTestCardGrid,
  type UnifiedTestCardItem,
} from "@/components/exam/unified-test-cards";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [params, tests, locale] = await Promise.all([
    searchParams,
    getCatalogCards("speaking"),
    getLocale(),
  ]);
  const selected = catalogSelection(
    tests,
    (t) => t.source,
    params,
    "source",
    "/speaking",
    process.env.IELTS_CATALOG_PAGINATION === "off"
  );
  return buildPublicPageMetadata(
    catalogMetadata("Speaking", selected, locale === "en")
  );
}

export default async function SpeakingCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string | string[]; page?: string | string[] }>;
}) {
  const [locale, params, tests] = await Promise.all([
    getLocale(),
    searchParams,
    getCatalogCards("speaking"),
  ]);
  const isEn = locale === "en";
  const {
    filter: selectedSource,
    canonical,
    pagination,
  } = catalogSelection(
    tests,
    (t) => t.source,
    params,
    "source",
    "/speaking",
    process.env.IELTS_CATALOG_PAGINATION === "off"
  );
  const cards = pagination.pageItems;

  const sourceCounts = new Map<string, number>();
  for (const t of tests) {
    sourceCounts.set(t.source, (sourceCounts.get(t.source) ?? 0) + 1);
  }
  const collections = Array.from(sourceCounts.entries()).map(([source, count]) => ({
    source,
    count,
  }));

  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Tests" : "Kho đề IELTS", pathname: "/tests" },
    { name: isEn ? "IELTS Speaking Tests" : "Kho đề IELTS Speaking", pathname: "/speaking" },
  ]);
  const itemList = buildCollectionItemListJsonLd({
    name: isEn ? "IELTS Speaking Practice Tests" : "Kho đề luyện thi IELTS Speaking",
    description: isEn
      ? "IELTS Speaking Parts 1–3 practice tests with examiner TTS and Onie scoring."
      : "Kho đề thi IELTS Speaking Part 1–3 kèm giọng đọc giám khảo và chấm điểm phát âm với Onie.",
    pathname: canonical,
    items: cards.map((t) => ({ name: t.title, pathname: `/speaking/${t.slug}` })),
    maxItems: 80,
  });

  const cardItems: UnifiedTestCardItem[] = cards.map((test) => {
    const totalQuestions = test.parts.reduce(
      (sum, part) => sum + part.questionCount,
      0
    );
    const topics = test.parts
      .map((p) => p.topic)
      .filter(Boolean)
      .join(" · ");

    return {
      id: test.slug,
      slug: test.slug,
      skill: "speaking",
      title: test.title,
      description:
        topics ||
        (isEn
          ? "Parts 1–3 speaking room with examiner voice, live mic recording, IPA scoring & target-band upgrades."
          : "Phòng thi nói đủ 3 phần: nghe giám khảo đọc câu hỏi, thu âm trực tiếp, chấm phát âm IPA & nâng cấp bài nói."),
      sourceLabel: test.source.replace(/\s+Academic$/i, ""),
      moduleLabel: "Academic",
      durationMinutes: 14,
      metaSummary: `${test.parts.length} ${isEn ? "parts" : "phần"} · ${totalQuestions} ${isEn ? "questions" : "câu"}`,
      primaryHref: `/speaking/${test.slug}`,
      partLinks: test.parts.map((part) => ({
        href: `/speaking/${test.slug}?mode=part&part=${part.partNumber}`,
        shortLabel: isEn ? `P${part.partNumber}` : `Phần ${part.partNumber}`,
        mobileLabel: isEn ? `Part ${part.partNumber}` : `Phần ${part.partNumber}`,
        title: `Part ${part.partNumber}${part.topic ? ` — ${part.topic}` : ""} (${part.questionCount} ${isEn ? "questions" : "câu"})`,
      })),
    };
  });

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Tests" : "Kho đề IELTS", href: "/tests" },
          { label: "Speaking" },
        ]}
      />

      <PublicPageHeader
        title={
          isEn
            ? "IELTS Speaking Practice Tests (Parts 1–3)"
            : "Kho đề luyện thi IELTS Speaking"
        }
        description={
          isEn
            ? "Select a Speaking test to practise Parts 1–3 with examiner TTS, live audio recording, word-level IPA pronunciation scoring, and Band 8+ speech upgrades."
            : "Chọn đề thi IELTS Speaking (Part 1, Part 2, Part 3) để luyện nói trực tuyến: nghe câu hỏi TTS, thu âm, chấm phát âm IPA từng từ và nâng cấp bài nói."
        }
        headingClassName="ht-tests-h1 text-2xl sm:text-3xl font-bold"
        actions={
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full sm:flex-wrap sm:overflow-visible">
            <Link href="/speaking/generator" prefetch={false} className={ps.utilityLink}>
              {isEn ? "Sample Generator" : "Tạo câu mẫu"}
            </Link>
            <Link
              href="/blog/forecast-speaking-quy-1-2027-part-1-2-3-bai-mau"
              prefetch={false}
              className={ps.utilityLink}
            >
              Forecast Q1 2027
            </Link>
            <Link href="/pronunciation" prefetch={false} className={ps.utilityLink}>
              {isEn ? "IPA Pronunciation" : "Phát âm IPA"}
            </Link>
            <Link href="/band-calculator" prefetch={false} className={ps.utilityLink}>
              {isEn ? "Band Calculator" : "Tính Band"}
            </Link>
          </div>
        }
      />

      <section className={ps.filterRow} aria-labelledby="speaking-collection-heading">
        <div className={ps.filterMeta}>
          <h2
            id="speaking-collection-heading"
            className="text-xs font-semibold text-slate-600 dark:text-slate-400"
          >
            {isEn ? "Collections" : "Bộ đề"}
          </h2>
          <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-400">
            {isEn ? `${pagination.totalItems} tests` : `${pagination.totalItems} đề`}
          </span>
        </div>

        <nav aria-labelledby="speaking-collection-heading" className={ps.filterRail}>
          <PublicFilterPill
            href="/speaking"
            label={isEn ? "All collections" : "Tất cả bộ đề"}
            active={selectedSource === "all"}
          />
          {collections.map(({ source, count }) => (
            <PublicFilterPill
              key={source}
              href={`/speaking?source=${encodeURIComponent(source)}`}
              label={source.replace(/\s+Academic$/i, "")}
              count={count}
              active={selectedSource === source}
            />
          ))}
        </nav>
      </section>

      {selectedSource === "all" && (
        <Link
          href={speakingStudyGuideHref}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          {isEn
            ? "How to practise IELTS Speaking at home"
            : "Lộ trình tự học IELTS Speaking tại nhà"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}

      <UnifiedTestCardGrid
        items={cardItems}
        isEn={isEn}
        emptyLabel={
          isEn
            ? "No Speaking tests match this filter."
            : "Không có đề Speaking phù hợp với bộ lọc này."
        }
      />

      <CatalogPagination
        {...pagination}
        basePath="/speaking"
        queryParams={{ source: selectedSource }}
        isEn={isEn}
      />
      <ForecastClusterStrip activeSkill="speaking" isEn={isEn} variant="hub" />
    </PublicPageShell>
  );
}
