import { onieFeatureText, onieSeo } from "@/lib/onie-copy";
import { hideFromPublicNavigation } from "@/lib/public-navigation";
import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getPublicFaqs, getStaticPageBySlug } from "@/lib/site-content";
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { renderBlogContentToSafeHtml } from "@/lib/sanitize";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PublicBreadcrumb, PublicPageShell, publicPageStyles as ps } from "@/components/public/page-shell";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await getStaticPageBySlug(`legal/${slug}`, false);
  if (!page) return { robots: { index: false, follow: false } };
  return buildPublicPageMetadata({
    title: page.title_vi,
    description:
      (slug === "faqs" ? onieFeatureText(page.seo_meta?.metaDescription) : page.seo_meta?.metaDescription) ||
      `${page.title_vi} — Quy định và thông tin chính thức của nền tảng luyện thi IELTS Ôn IELTS (onielts.vn).`,
    pathname: `/legal/${slug}`,
    seoMeta: slug === "faqs" ? onieSeo(page.seo_meta) : page.seo_meta,
    type: "article",
  });
}

export default async function LegalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [locale, cmsPage, faqs] = await Promise.all([
    getLocale(),
    getStaticPageBySlug(`legal/${slug}`, false),
    slug === "faqs" ? getPublicFaqs() : Promise.resolve([]),
  ]);

  if (!cmsPage) notFound();

  const isEn = locale === "en";
  const title = isEn ? cmsPage.title_en || cmsPage.title_vi : cmsPage.title_vi;
  const rawBody = isEn ? cmsPage.body_en || cmsPage.body_vi : cmsPage.body_vi;
  const safeHtml = renderBlogContentToSafeHtml(slug === "faqs" ? onieFeatureText(rawBody) : rawBody, (href) => !hideFromPublicNavigation(href));
  const updatedLabel = new Date(cmsPage.updated_at).toLocaleDateString(
    isEn ? "en-US" : "vi-VN",
    { timeZone: "Asia/Ho_Chi_Minh" }
  );

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: title, pathname: `/legal/${slug}` },
  ]);

  const faqJsonLd =
    slug === "faqs" && faqs.length > 0
      ? buildFaqPageJsonLd(
          faqs.map((f) => ({
            question: isEn ? f.question_en || f.question_vi : f.question_vi,
            answer: isEn ? f.answer_en || f.answer_vi : f.answer_vi,
          }))
        )
      : null;

  return (
    <PublicPageShell width="narrow" pattern="editorial">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
        />
      )}

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: title },
        ]}
      />

      <Card className="p-6 sm:p-10 space-y-6">
        <div className="border-b border-slate-100 pb-5 dark:border-slate-800">
          <p className="text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            {isEn ? `Last updated: ${updatedLabel}` : `Cập nhật lần cuối: ${updatedLabel}`}
          </p>
          <h1 className="ht-pages-h1 mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
        </div>

        <div
          data-heading-scope="pages"
          className={`cms-richtext max-w-none text-slate-700 dark:text-slate-300 ${ps.editorialProse}`}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        {slug === "faqs" && faqs.length > 0 && (
          <div className="space-y-4 border-t border-slate-100 pt-6 dark:border-slate-800">
            {faqs.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl border border-slate-200 p-5 space-y-2 dark:border-slate-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="ht-pages-h2 text-base font-bold text-slate-900 dark:text-white">
                    {isEn ? f.question_en || f.question_vi : f.question_vi}
                  </h2>
                  <Badge variant="secondary">{f.category === "ai" ? "Onie" : f.category}</Badge>
                </div>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {isEn ? f.answer_en || f.answer_vi : f.answer_vi}
                </p>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-5 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <Link href="/about" className="hover:text-emerald-700 hover:underline">
            {isEn ? "About Ôn IELTS" : "Giới thiệu"}
          </Link>
          <Link href="/contact" className="hover:text-emerald-700 hover:underline">
            {isEn ? "Contact" : "Liên hệ"}
          </Link>
          <Link href="/legal/privacy" className="hover:text-emerald-700 hover:underline">
            {isEn ? "Privacy Policy" : "Chính sách bảo mật"}
          </Link>
          <Link href="/legal/terms" className="hover:text-emerald-700 hover:underline">
            {isEn ? "Terms of Service" : "Điều khoản sử dụng"}
          </Link>
          <Link href="/legal/dmca" className="hover:text-emerald-700 hover:underline">
            {isEn ? "Copyright & DMCA" : "Chính sách bản quyền / DMCA"}
          </Link>
        </div>
      </Card>
    </PublicPageShell>
  );
}
