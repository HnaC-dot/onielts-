import { oniePost } from "@/lib/onie-copy";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, Clock, Crown, Star } from "lucide-react";
import { getBlogPosts } from "@/lib/db";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { BlogNewsletterBox } from "@/components/blog-article-widgets";
import { BlogCover } from "@/components/blog-cover";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  PublicBreadcrumb,
  PublicPageHeader,
  PublicPageShell,
  publicPageStyles as ps,
} from "@/components/public/page-shell";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const [params, posts] = await Promise.all([searchParams, getBlogPosts(false)]);
  const activeCategory = params.category?.trim() || "";
  return buildPublicPageMetadata({
    title: "Blog & Kinh nghiệm tự học IELTS",
    description: `${posts.length} bài viết nguyên bản hướng dẫn lộ trình ôn thi, quy tắc tính điểm Band, cách sửa lỗi phát âm và mẹo chinh phục IELTS cho người Việt.`,
    pathname: "/blog",
    type: "website",
    ...(activeCategory ? { noindex: true, robotsFollow: true } : {}),
  });
}

export default async function BlogIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const [params, locale, allPosts] = await Promise.all([
    searchParams,
    getLocale(),
    getBlogPosts(false),
  ]);
  const isEn = locale === "en";
  const activeCategory = params.category?.trim() || "";

  const categories = Array.from(new Set(allPosts.map((p) => p.category))).filter(
    Boolean
  );

  // Featured posts first, then newest
  const sorted = [...allPosts].sort((a, b) => {
    if (Boolean(a.is_featured) !== Boolean(b.is_featured)) {
      return a.is_featured ? -1 : 1;
    }
    return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
  });

  const posts = activeCategory
    ? sorted.filter((p) => p.category === activeCategory)
    : sorted;

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: "Blog & Mẹo thi IELTS", pathname: "/blog" },
  ]);

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Blog" : "Blog & Mẹo thi IELTS" },
        ]}
      />

      <PublicPageHeader
        title={isEn ? "Ôn IELTS Study Blog & Guides" : "Blog & Kinh nghiệm tự học IELTS"}
        description={
          isEn
            ? "Original IELTS roadmaps, band rounding explanations, and practical study habits."
            : "Tổng hợp lộ trình tự học, chiến thuật phòng thi và mẹo tăng điểm thực chiến."
        }
        headingClassName="ht-blog-h1 text-2xl sm:text-3xl font-bold"
      />

      {/* Category Filter Pills */}
      {categories.length > 1 && (
        <nav aria-label={isEn ? "Blog categories" : "Chuyên mục bài viết"} className={ps.filterRail}>
          <Link
            href="/blog"
            prefetch={false}
            aria-current={!activeCategory ? "page" : undefined}
            className={`${ps.pill} ${!activeCategory ? ps.pillActive : ""}`}
          >
            <span>{isEn ? "All" : "Tất cả"}</span>
            <span className={ps.pillCount}>{allPosts.length}</span>
          </Link>
          {categories.map((cat) => (
            <Link
              key={cat}
              href={`/blog?category=${encodeURIComponent(cat)}`}
              rel="nofollow"
              prefetch={false}
              aria-current={activeCategory === cat ? "page" : undefined}
              className={`${ps.pill} ${activeCategory === cat ? ps.pillActive : ""}`}
            >
              <span>{cat}</span>
            </Link>
          ))}
        </nav>
      )}

      {posts.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          {isEn
            ? "No articles found in this category yet."
            : "Chưa có bài viết nào trong danh mục này."}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map(oniePost).map((post, idx) => (
            <Link key={post.id} href={`/blog/${post.slug}`} prefetch={false} className="group block">
              <Card className="flex h-full flex-col justify-between overflow-hidden transition group-hover:border-emerald-400">
                <div>
                  <BlogCover
                    coverImageUrl={post.cover_image_url}
                    alt={
                      post.seo_meta?.coverImageAlt ||
                      (isEn ? post.title_en : post.title_vi)
                    }
                    title={isEn ? post.title_en : post.title_vi}
                    category={post.category}
                    slug={post.slug}
                    isEn={isEn}
                    variant="card"
                    loading={idx < 3 ? "eager" : "lazy"}
                    fetchPriority={idx === 0 ? "high" : undefined}
                  />
                  <div className="p-5 pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge>{post.category}</Badge>
                        {post.is_featured && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                            {isEn ? "Featured" : "Nổi bật"}
                          </span>
                        )}
                        {post.is_premium && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                            <Crown className="h-2.5 w-2.5" aria-hidden="true" /> Premium
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {post.read_minutes} {isEn ? "min" : "phút"}
                      </span>
                    </div>
                    <h2 className="mt-3.5 text-base font-bold leading-snug text-slate-900 group-hover:text-emerald-700 group-hover:underline dark:text-white dark:group-hover:text-emerald-400">
                      {isEn ? post.title_en : post.title_vi}
                    </h2>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {isEn ? post.excerpt_en : post.excerpt_vi}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 px-5 py-3.5 text-xs dark:border-slate-800">
                  <span className="truncate text-slate-500">{post.author_name}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                    {isEn ? "Read more" : "Đọc bài"} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {!activeCategory && <ForecastClusterStrip isEn={isEn} variant="blog" />}

      <BlogNewsletterBox isEn={isEn} />
    </PublicPageShell>
  );
}
