/* eslint-disable @next/next/no-img-element */
import React from "react";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { isStaffRole } from "@/lib/admin-auth";
import { getCourseBySlug, getUserCourseProgress } from "@/lib/db";
import {
  buildBreadcrumbJsonLd,
  buildCourseJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { CoursePlayerClient } from "@/components/course-player-client";
import { Badge } from "@/components/ui/badge";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const course = await getCourseBySlug(slug, false);
  if (!course) return { robots: { index: false, follow: false } };
  return buildPublicPageMetadata({
    title: course.title_vi,
    description: course.description_vi,
    pathname: `/courses/${course.slug}`,
    imageUrl: course.cover_image_url,
    imageAlt: course.seo_meta?.coverImageAlt || course.title_vi,
    seoMeta: course.seo_meta,
    type: "website",
  });
}

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string; lesson?: string }>;
}) {
  const [{ slug }, query, locale, user] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getCurrentUser(),
  ]);
  const isStaff = Boolean(user && isStaffRole(user.role));
  const isPreview = query.preview === "1" && isStaff;

  const course = await getCourseBySlug(slug, isPreview);
  const isEn = locale === "en";
  if (!course) notFound();

  const progressList = await getUserCourseProgress(user?.id ?? null);
  const prog = progressList.find((p) => p.course_id === course.id);

  const courseJsonLd = buildCourseJsonLd(course);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Trang chủ", pathname: "/" },
    { name: "Khóa học IELTS", pathname: "/courses" },
    { name: course.title_vi, pathname: `/courses/${course.slug}` },
  ]);

  return (
    <PublicPageShell pattern="workspace">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(courseJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "Courses" : "Khóa học IELTS", href: "/courses" },
          { label: isEn ? course.title_en : course.title_vi },
        ]}
      />

      {!course.is_published && isPreview && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          Chế độ xem trước bản nháp (chỉ Admin / Editor nhìn thấy).
        </div>
      )}


      <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
        <div className={course.cover_image_url ? "lg:col-span-8" : "lg:col-span-12"}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Target {course.target_band}</Badge>
            <Badge variant="secondary">{course.level}</Badge>
            {course.is_premium && <Badge variant="amber">Premium</Badge>}
          </div>
          <h1 className="ht-courses-h1 mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {isEn ? course.title_en : course.title_vi}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {isEn ? course.description_en : course.description_vi}
          </p>
        </div>
        {course.cover_image_url && (
          <div className="lg:col-span-4">
            <img
              src={course.cover_image_url}
              alt={course.seo_meta?.coverImageAlt || course.title_vi}
              fetchPriority="high"
              decoding="async"
              width={640}
              height={352}
              className="h-44 w-full rounded-2xl border border-slate-200 object-cover shadow-xs dark:border-slate-800"
            />
          </div>
        )}
      </div>

      <CoursePlayerClient
        course={course}
        initialCompletedIds={prog?.completed_lesson_ids ?? []}
        initialLessonId={query.lesson}
      />
    </PublicPageShell>
  );
}
