import { onieFeatureText, oniePost } from "@/lib/onie-copy";
import { hideFromPublicNavigation } from "@/lib/public-navigation";
import { AnnotationSurface } from "@/components/exam/annotation-surface";
import { BlogCover } from "@/components/blog-cover";
import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Clock,
  Crown,
  Eye,
  HelpCircle,
  ListTree,
  RefreshCw,
  Star,
} from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { getBlogPostBySlug, getBlogPosts } from "@/lib/db";
import { isBlogPostPubliclyVisible } from "@/lib/blog-shared";
import { extractTocAndInjectAnchors } from "@/lib/content-production-shared";
import { renderBlogContentToSafeHtml } from "@/lib/sanitize";
import { speakingStudyGuideHref } from "@/lib/practice-guides";
import {
  FORECAST_Q1_2027_MASTER_HUB,
  getCollectionDirectoryByBlogSlug,
  getForecastClusterByBlogSlug,
  getForecastQ1_2027UpgradeLink,
  isForecastHubClusterSlug,
} from "@/lib/seo-clusters";
import { CollectionLiveTestDirectory } from "@/components/seo/collection-live-test-directory";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { ForecastLiveTestDirectory } from "@/components/seo/forecast-live-test-directory";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  getAppBaseUrl,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import type { BlogPost } from "@/lib/types";
import {
  BlogNewsletterBox,
  BlogShareButtons,
} from "@/components/blog-article-widgets";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const raw = await getBlogPostBySlug(slug, false);
  const post = raw && oniePost(raw);
  if (!post) return { robots: { index: false, follow: false } };

  return buildPublicPageMetadata({
    title: post.title_vi,
    description: post.excerpt_vi,
    pathname: `/blog/${post.slug}`,
    imageUrl: post.cover_image_url,
    imageAlt: post.seo_meta?.coverImageAlt || post.title_vi,
    seoMeta: post.seo_meta,
    type: "article",
    publishedTime: post.published_at,
    authors: [post.author_name],
    keywords: post.tags ?? [],
  });
}

function selectRelatedPosts(current: BlogPost, allPublished: BlogPost[], limit = 3): BlogPost[] {
  const currentTags = new Set(
    (current.tags ?? []).map((t) => t.trim().toLowerCase())
  );

  return allPublished
    .filter((p) => p.id !== current.id && p.slug !== current.slug)
    .map((candidate) => {
      let score = 0;
      if (candidate.category === current.category) score += 4;
      for (const tag of candidate.tags ?? []) {
        if (currentTags.has(tag.trim().toLowerCase())) score += 2;
      }
      if (candidate.is_featured) score += 0.5;
      return { post: candidate, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (
        new Date(b.post.published_at).getTime() -
        new Date(a.post.published_at).getTime()
      );
    })
    .slice(0, limit)
    .map((x) => x.post);
}

export default async function BlogDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ slug }, query, locale] = await Promise.all([
    params,
    searchParams,
    getLocale(),
  ]);
  const isEn = locale === "en";

  let allowPreview = false;
  if (query.preview === "1") {
    const authState = await getAuthState();
    if (
      authState.user &&
      isStaffRole(authState.user.role) &&
      !authState.user.is_locked
    ) {
      allowPreview = true;
    }
  }

  const [raw, allPublished] = await Promise.all([
    getBlogPostBySlug(slug, allowPreview),
    getBlogPosts(false),
  ]);
  if (!raw) notFound();
  const post = oniePost(raw);

  const isUnpublishedPreview = allowPreview && !isBlogPostPubliclyVisible(post);
  const rawContent = isEn ? post.content_en : post.content_vi;
  const safeHtml = renderBlogContentToSafeHtml(onieFeatureText(rawContent), (href) => !hideFromPublicNavigation(href));
  const { htmlWithAnchors, items: tocItems } =
    extractTocAndInjectAnchors(safeHtml);

  const relatedPosts = selectRelatedPosts(raw, allPublished, 3).map(oniePost);
  const articleTitle = isEn ? post.title_en : post.title_vi;
  const articlePath = `/blog/${post.slug}`;
  const canonicalShareUrl = `${getAppBaseUrl()}${articlePath}`;
  const forecastPillar = getForecastClusterByBlogSlug(post.slug);
  const collectionDirectory = !forecastPillar ? getCollectionDirectoryByBlogSlug(post.slug) : undefined;
  const forecastQ1Upgrade = getForecastQ1_2027UpgradeLink(post.slug);
  const showForecastCluster = isForecastHubClusterSlug(post.slug);

  const publishedDateLabel = new Date(post.published_at).toLocaleDateString(
    isEn ? "en-GB" : "vi-VN",
    { timeZone: "Asia/Ho_Chi_Minh" }
  );
  const updatedIso = post.updated_at || post.published_at;
  const updatedDateLabel = new Date(updatedIso).toLocaleDateString(
    isEn ? "en-GB" : "vi-VN",
    { timeZone: "Asia/Ho_Chi_Minh" }
  );

  const articleJsonLd = buildArticleJsonLd(post);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: "Blog & Mẹo thi IELTS", pathname: "/blog" },
    { name: post.title_vi, pathname: `/blog/${post.slug}` },
  ]);
  const rawFaqs =
    isEn && post.seo_meta?.faqEn && post.seo_meta.faqEn.length > 0
      ? post.seo_meta.faqEn
      : post.seo_meta?.faq ?? [];
  const faqItems = rawFaqs.filter(
    (item) => item.question?.trim() && item.answer?.trim()
  );
  const faqJsonLd = faqItems.length > 0 ? buildFaqPageJsonLd(faqItems) : null;

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleJsonLd) }}
      />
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

      {isUnpublishedPreview && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-4 w-4" />
            Chế độ Xem trước ({post.status === "scheduled" ? "Lên lịch đăng" : "Bản nháp"}) — Khách truy cập chưa thấy bài này.
          </span>
          <Link
            href={`/admin/blog/${post.id}`}
            className="underline hover:text-amber-700"
          >
            Quay lại trình soạn thảo
          </Link>
        </div>
      )}

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/" className="hover:text-emerald-700 dark:hover:text-emerald-400">
          {isEn ? "Home" : "Trang chủ"}
        </Link>
        <span>/</span>
        <Link href="/blog" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
          {isEn ? "Blog" : "Blog & Mẹo thi"}
        </Link>
      </nav>

      <Card className="overflow-hidden">
        <BlogCover
          coverImageUrl={post.cover_image_url}
          alt={
            post.seo_meta?.coverImageAlt ||
            post.seo_meta?.ogImageAlt ||
            articleTitle
          }
          title={articleTitle}
          category={post.category}
          slug={post.slug}
          isEn={isEn}
          variant="hero"
          loading="eager"
          fetchPriority="high"
        />

        <div className="p-6 sm:p-10 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{post.category}</Badge>
              {post.is_featured && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <Star className="h-3 w-3 fill-current" />
                  {isEn ? "Featured" : "Nổi bật"}
                </span>
              )}
              {post.is_premium && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                  <Crown className="h-3 w-3" /> Premium
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                {post.read_minutes} {isEn ? "min read" : "phút đọc"}
              </span>
              <span className="text-xs text-slate-500">· {post.author_name}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" />
                {isEn ? "Published:" : "Đăng ngày:"} {publishedDateLabel}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <RefreshCw className="h-3.5 w-3.5" />
                {isEn ? "Updated:" : "Cập nhật:"} {updatedDateLabel}
              </span>
            </div>

            <h1
              className="ht-blog-h1 text-3xl font-bold leading-tight text-slate-900 dark:text-white"
              data-title-size={post.title_size || post.seo_meta?.titleSize || undefined}
            >
              {articleTitle}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn ? post.excerpt_en : post.excerpt_vi}
            </p>

            <div className="pt-1">
              <BlogShareButtons
                url={canonicalShareUrl}
                title={articleTitle}
                isEn={isEn}
              />
            </div>
          </div>

          {tocItems.length >= 2 && (
            <nav
              aria-label={isEn ? "Table of contents" : "Mục lục bài viết"}
              className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <ListTree className="h-4 w-4 text-emerald-600" />
                {isEn ? "Table of Contents" : "Mục lục bài viết"}
              </div>
              <ol className="space-y-1.5 text-xs">
                {tocItems.map((item) => (
                  <li
                    key={item.id}
                    className={item.level === 3 ? "pl-4" : "font-semibold"}
                  >
                    <a
                      href={`#${item.id}`}
                      className="text-slate-700 transition hover:text-emerald-700 hover:underline dark:text-slate-300 dark:hover:text-emerald-400"
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {forecastQ1Upgrade && (
            <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/30">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                  {isEn
                    ? "New: Q1 2027 Forecast Update Available"
                    : "Cập nhật mới nhất cho kỳ thi Quý 1 2027"}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  {isEn
                    ? `Taking IELTS in Jan–Apr 2027? Switch to ${forecastQ1Upgrade.titleEn}.`
                    : `Dự thi giai đoạn tháng 1–4/2027? Xem ngay ${forecastQ1Upgrade.titleVi} hoặc `}
                  {!isEn && (
                    <Link
                      href={FORECAST_Q1_2027_MASTER_HUB.href}
                      className="font-semibold text-emerald-700 underline dark:text-emerald-400"
                    >
                      trọn bộ 4 kỹ năng Q4 2026 – Q1 2027
                    </Link>
                  )}
                  {!isEn ? "." : ""}
                </p>
              </div>
              <Link
                href={forecastQ1Upgrade.href}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                <span>{isEn ? forecastQ1Upgrade.shortEn : `Xem ${forecastQ1Upgrade.shortVi}`}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {forecastPillar && (
            <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/70 dark:bg-emerald-950/30">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {isEn
                    ? `Ready to practise ${forecastPillar.shortEn}?`
                    : `Làm thử ngay bộ ${forecastPillar.shortVi} chuẩn máy tính`}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isEn
                    ? "Try Part 1 / Task 1 free with no sign-in required — instant Band scoring & Onie feedback."
                    : "Thử ngay Phần 1 / Task 1 miễn phí không cần đăng nhập — chấm Band tự động & lời giải chi tiết."}
                </p>
              </div>
              <Link
                href={forecastPillar.hubHref}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700"
              >
                <span>{isEn ? "Open Practice Room" : "Vào phòng luyện đề"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <AnnotationSurface contextId={`blog:${post.slug}:${isEn ? "en" : "vi"}`} source={isEn ? post.title_en : post.title_vi}>
            <div
            data-heading-scope="blog"
            className="cms-richtext border-t border-slate-100 pt-6 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-300 [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24"
            dangerouslySetInnerHTML={{ __html: htmlWithAnchors }}
            />
          </AnnotationSurface>

          {forecastPillar && (
            <ForecastLiveTestDirectory skill={forecastPillar.skill} isEn={isEn} />
          )}

          {collectionDirectory && (
            <CollectionLiveTestDirectory rule={collectionDirectory} isEn={isEn} />
          )}

          {articlePath === speakingStudyGuideHref && (
            <section aria-labelledby="speaking-recording-check" className="space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800">
              <h2 id="speaking-recording-check" className="text-lg font-bold text-slate-900 dark:text-white">
                {isEn ? "Compare two recordings of the same answer" : "So sánh hai bản thu của cùng một câu trả lời"}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {isEn
                  ? "Choose a Part 2 cue card and make your first recording. Listen once and mark one pause where you lost your train of thought or one point that needed an example. Change your notes for that point, then record the same cue card again. For Part 3, try answering a related question with a reason and one concrete example."
                  : "Chọn một đề Part 2 và thu âm lần đầu. Khi nghe lại, đánh dấu một chỗ bạn bị ngập ngừng hoặc một ý còn thiếu ví dụ. Sửa ghi chú ở đúng chỗ đó rồi thu âm lại cùng đề để so sánh. Sang Part 3, thử trả lời một câu hỏi liên quan và bổ sung lý do cùng một ví dụ cụ thể."}
              </p>
              <Link
                href="/speaking"
                className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {isEn ? "Choose a Speaking practice test" : "Chọn đề Speaking để thu âm thử"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </section>
          )}

          {faqItems.length > 0 && (
            <section
              aria-labelledby="blog-faq-heading"
              className="space-y-3 border-t border-slate-100 pt-6 dark:border-slate-800"
            >
              <div className="flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h2
                  id="blog-faq-heading"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  {isEn ? "Frequently Asked Questions" : "Câu hỏi thường gặp (FAQ)"}
                </h2>
              </div>
              <div className="space-y-2.5">
                {faqItems.map((item, idx) => (
                  <details
                    key={idx}
                    open
                    className="group rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-slate-900 dark:text-white [&::-webkit-details-marker]:hidden">
                      <span>{item.question}</span>
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* E-E-A-T Author & Editorial Review Box */}
          <aside className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  {isEn ? "Editorial & Academic Review" : "Biên soạn & Kiểm duyệt học thuật"}
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {post.author_name || "Đội ngũ học thuật Ôn IELTS"}
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {isEn
                    ? "Published by the Ôn IELTS academic team (onielts.vn) for Vietnamese IELTS self-learners. Content is periodically reviewed against the latest official IELTS scoring criteria."
                    : "Biên soạn và kiểm duyệt bởi đội ngũ học thuật Ôn IELTS (onielts.vn), cập nhật định kỳ theo tiêu chí chấm thi IELTS mới nhất dành cho người tự học tại Việt Nam."}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 text-xs font-semibold">
                <Link
                  href="/about"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {isEn ? "About us" : "Về đội ngũ"}
                </Link>
                <Link
                  href="/band-calculator"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  {isEn ? "Band Calculator" : "Tính điểm IELTS"}
                </Link>
                <Link
                  href="/tests"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white hover:bg-emerald-700"
                >
                  {isEn ? "Practice IELTS" : "Luyện đề ngay"}
                </Link>
              </div>
            </div>
          </aside>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
            {post.tags && post.tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-500">Tags:</span>
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : (
              <div />
            )}
            <BlogShareButtons
              url={canonicalShareUrl}
              title={articleTitle}
              isEn={isEn}
            />
          </div>
        </div>
      </Card>

      {showForecastCluster && (
        <ForecastClusterStrip
          activeSkill={forecastPillar?.skill}
          isEn={isEn}
          variant="blog"
        />
      )}

      <BlogNewsletterBox sourceSlug={post.slug} isEn={isEn} />

      {relatedPosts.length > 0 && (
        <section className="space-y-4 pt-2" aria-labelledby="related-posts-heading">
          <div className="flex items-center justify-between">
            <h2
              id="related-posts-heading"
              className="text-lg font-bold text-slate-900 dark:text-white"
            >
              {isEn ? "Related IELTS Articles" : "Bài viết liên quan"}
            </h2>
            <Link
              href="/blog"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              {isEn ? "All articles" : "Xem tất cả"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {relatedPosts.map((rel) => (
              <Link key={rel.id} href={`/blog/${rel.slug}`}>
                <Card className="flex h-full flex-col justify-between p-4 transition hover:border-emerald-400 hover:shadow-sm">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">{rel.category}</Badge>
                      <span className="text-[11px] text-slate-400">
                        {rel.read_minutes} {isEn ? "min" : "phút"}
                      </span>
                    </div>
                    <h3 className="line-clamp-2 text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {isEn ? rel.title_en : rel.title_vi}
                    </h3>
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {isEn ? rel.excerpt_en : rel.excerpt_vi}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {isEn ? "Read guide" : "Đọc tiếp"}
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
