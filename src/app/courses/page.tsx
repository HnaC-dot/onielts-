/* eslint-disable @next/next/no-img-element */
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, BookOpen, Clock } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getCourses, getUserCourseProgress } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PublicBreadcrumb, PublicPageHeader, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const courses = await getCourses(false);
  const totalLessons = courses.reduce((sum, c) => sum + c.lessons.length, 0);
  const meta = await buildPublicPageMetadata({
    title: "Khóa học tự học IELTS theo lộ trình (5.0 → 7.5+)",
    description:
      courses.length > 0
        ? `${courses.length} khóa học IELTS nguyên bản (${totalLessons} bài học) có lưu tiến độ từng bài, tóm tắt cốt lõi và bài kiểm tra nhanh sau mỗi bài.`
        : "Các khóa học tự học IELTS theo lộ trình 5.0 → 7.5+ có lưu tiến độ từng bài, tóm tắt cốt lõi và bài kiểm tra nhanh sau mỗi bài.",
    pathname: "/courses",
    type: "website",
  });
  return courses.length === 0 ? { ...meta, robots: { index: false, follow: true } } : meta;
}

export default async function CoursesIndexPage() {
  const [locale, user, courses] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    getCourses(),
  ]);
  const isEn = locale === "en";
  const courseProgress = await getUserCourseProgress(user?.id ?? null);

  return (
    <PublicPageShell pattern="catalog">
      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: isEn ? "IELTS Courses" : "Khóa học IELTS" },
        ]}
      />
      <PublicPageHeader
        title={isEn ? "Structured IELTS Courses" : "Khóa học IELTS theo lộ trình"}
        description={
          isEn
            ? "Follow step-by-step original IELTS courses with tracked lesson completion and quick quizzes."
            : "Học bài bản từng kỹ năng kèm thanh theo dõi tiến độ hoàn thành và câu hỏi ôn tập ngay sau bài học."
        }
        headingClassName="ht-courses-h1 text-2xl sm:text-3xl font-bold"
      />

      {courses.length === 0 ? (
        <Card className="p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <BookOpen className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEn ? "IELTS courses are being updated" : "Khóa học IELTS đang được cập nhật"}
            </h2>
            <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-slate-400">
              {isEn
                ? "No structured courses are published right now. Explore our full IELTS practice tests and daily exams while new lessons are being prepared."
                : "Hiện chưa có khóa học nào được xuất bản. Bạn có thể luyện tập ngay với kho đề thi IELTS 4 kỹ năng và Đề thi mỗi ngày trong lúc chờ cập nhật."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link href="/tests">
              <Button>{isEn ? "Browse IELTS Tests" : "Xem kho đề IELTS"}</Button>
            </Link>
            <Link href="/daily-exam">
              <Button variant="outline">{isEn ? "Daily Exam" : "Làm đề thi mỗi ngày"}</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          {courses.map((course) => {
            const prog = courseProgress.find((p) => p.course_id === course.id);
            const pct = prog?.progress_percent ?? 0;

            return (
              <Link key={course.id} href={`/courses/${course.slug}`}>
                <Card className="flex h-full flex-col justify-between overflow-hidden transition hover:border-emerald-400 hover:shadow-md">
                  <div>
                    {course.cover_image_url && (
                      <img
                        src={course.cover_image_url}
                        alt={course.seo_meta?.coverImageAlt || (isEn ? course.title_en : course.title_vi)}
                        loading="lazy"
                        decoding="async"
                        width={640}
                        height={320}
                        className="h-40 w-full object-cover border-b border-slate-100 dark:border-slate-800"
                      />
                    )}
                    <div className="p-6 pb-0">
                      <div className="flex items-center justify-between">
                        <Badge>Target {course.target_band}</Badge>
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {course.duration_hours}h
                        </span>
                      </div>
                      <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
                        {isEn ? course.title_en : course.title_vi}
                      </h2>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {isEn ? course.description_en : course.description_vi}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6 space-y-3 border-t border-slate-100 px-6 pb-6 pt-4 dark:border-slate-800">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                        <span>{isEn ? "Progress" : "Tiến độ"}</span>
                        <span className="text-emerald-700 dark:text-emerald-400">{pct}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                        <BookOpen className="h-3.5 w-3.5" />
                        {course.lessons.length} {isEn ? "lessons" : "bài học"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        {pct > 0 ? (isEn ? "Continue" : "Học tiếp") : isEn ? "Start" : "Vào học"}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </PublicPageShell>
  );
}
