import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { getIeltsTestSummaries, getPronunciationSounds } from "@/lib/db";
import { getPlatformCounts } from "@/lib/platform-stats";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { listeningHubHref, LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { Card } from "@/components/ui/card";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const counts = await getPlatformCounts();
  return buildPublicPageMetadata({
    title: "Sơ đồ trang Ôn IELTS (HTML Sitemap)",
    description: `Danh mục toàn bộ ${counts.publishedTestCount} đề thi IELTS, ${counts.ipaSoundCount} âm IPA và ${counts.blogPostCount} bài viết trên Ôn IELTS.`,
    pathname: "/sitemap-html",
    type: "website",
  });
}

export default async function HtmlSitemapPage() {
  const [locale, pronunciationSounds, tests] = await Promise.all([
    getLocale(),
    getPronunciationSounds(),
    getIeltsTestSummaries(false).catch(() => []),
  ]);
  const isEn = locale === "en";
  const readingCount = tests.filter((t) => t.skill === "reading").length;
  const listeningCount = tests.filter((t) => t.skill === "listening").length;

  const groups = [
    {
      title: isEn ? "IELTS Practice & Exams" : "Luyện thi IELTS & Bảng xếp hạng",
      links: [
        { href: "/tests", label: isEn ? "All IELTS Practice Tests" : "Tất cả đề thi IELTS" },
        {
          href: READING_TESTS_HUB,
          label: isEn
            ? `IELTS Reading Tests (${readingCount} tests)`
            : `Kho đề IELTS Reading có đáp án (${readingCount} đề)`,
        },
        {
          href: LISTENING_TESTS_HUB,
          label: isEn
            ? `IELTS Listening Tests (${listeningCount} tests)`
            : `Kho đề IELTS Listening có đáp án (${listeningCount} đề)`,
        },
        { href: "/tests?skill=reading&source=cambridge&module=academic", label: "Cambridge IELTS 10–21 Reading" },
        { href: "/tests?skill=reading&source=forecast&module=academic", label: "IELTS Reading Forecast 2026" },
        { href: "/tests?skill=reading&source=ielts-vol&module=academic", label: "IELTS Vol 1–9 Reading" },
        { href: "/mock-test", label: isEn ? "Full 4-Skill Mock Test & TRF" : "Thi thử IELTS 4 Kỹ năng & Phiếu TRF" },
        { href: "/daily-exam", label: isEn ? "Daily Exam" : "Đề thi mỗi ngày" },
        { href: "/leaderboard", label: isEn ? "Leaderboards" : "Bảng xếp hạng" },
        { href: "/band-calculator", label: isEn ? "IELTS Band Calculator" : "Tính điểm Band IELTS" },
      ],
    },
    {
      title: isEn ? "Onie Writing & Speaking" : "Luyện viết & Luyện nói cùng Onie",
      links: [
        { href: "/writing", label: isEn ? "IELTS Writing Practice" : "Kho đề IELTS Writing" },
        { href: "/writing/generator", label: isEn ? "Band 9 Writing Generator" : "Tạo bài mẫu Writing Band 9" },
        { href: "/writing/exercises", label: isEn ? "Writing Improvement Exercises" : "Bài tập nâng cấp câu viết" },
        { href: "/speaking", label: isEn ? "IELTS Speaking Practice" : "Kho đề IELTS Speaking" },
        { href: "/speaking/generator", label: isEn ? "Speaking Sample Generator" : "Tạo câu trả lời mẫu Speaking" },
      ],
    },
    {
      title: isEn ? "Learning Hub" : "Thư viện học tập",
      links: [
        { href: "/pronunciation", label: isEn ? "IPA Pronunciation" : "Phát âm bảng IPA" },
        { href: listeningHubHref(), label: isEn ? "Listening Practice" : "Luyện nghe" },
        { href: "/blog", label: "Blog IELTS" },
      ],
    },
    {
      title: isEn ? "Company & Legal" : "Thông tin & Pháp lý",
      links: [
        { href: "/about", label: isEn ? "About Us" : "Giới thiệu" },
        { href: "/pricing", label: isEn ? "Pricing" : "Bảng giá Premium" },
        { href: "/feature-requests", label: isEn ? "Feature Requests" : "Đề xuất tính năng" },
        { href: "/contact", label: isEn ? "Contact" : "Liên hệ" },
        { href: "/legal/privacy", label: isEn ? "Privacy Policy" : "Chính sách bảo mật" },
        { href: "/legal/terms", label: isEn ? "Terms of Service" : "Điều khoản sử dụng" },
        { href: "/legal/dmca", label: isEn ? "Copyright & DMCA Policy" : "Chính sách bản quyền / DMCA" },
        { href: "/legal/disclaimers", label: isEn ? "Disclaimers" : "Miễn trừ trách nhiệm" },
        { href: "/legal/refund-policy", label: isEn ? "Payment Policy" : "Chính sách thanh toán" },
        { href: "/legal/faqs", label: "FAQs" },
      ],
    },
  ];

  return (
    <PublicPageShell pattern="catalog">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "HTML Sitemap" : "Sơ đồ trang" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "HTML Sitemap" : "Sơ đồ trang Ôn IELTS"}
        description={
          isEn
            ? "Find practice tests, listening lessons, and study resources on Ôn IELTS."
            : "Tìm đề thi, bài luyện nghe và tài liệu học trên Ôn IELTS."
        }
        headingClassName="ht-pages-h1 text-2xl sm:text-3xl font-bold"
      />

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <Card key={g.title} className="p-6">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{g.title}</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-400">
              {g.links.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    rel={item.href.includes("?") ? "nofollow" : undefined}
                    prefetch={false}
                    className="hover:text-emerald-600 hover:underline"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}

        <Card className="p-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {isEn ? "IPA Pronunciation Pages" : "Trang từng âm IPA"}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {pronunciationSounds.map((s) => (
              <Link
                key={s.slug}
                href={`/pronunciation/${s.slug}`}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700"
              >
                {s.symbol}
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </PublicPageShell>
  );
}
