import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getDictationLessons } from "@/lib/db";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { DictationClient } from "@/components/dictation-client";
import { dictationLessonHref, listeningHubHref } from "@/lib/public-navigation";
import { buildBreadcrumbJsonLd, serializeJsonLd } from "@/lib/seo";

type PageProps = { searchParams: Promise<{ lesson?: string; mode?: string }> };

export async function generateMetadata({ searchParams }: PageProps) {
  const [locale, { lesson: slug }] = await Promise.all([getLocale(), searchParams]);
  if (!slug) return {};
  const lesson = (await getDictationLessons()).find((item) => item.slug === slug);
  if (!lesson) return {};
  const isEn = locale === "en";
  return buildPublicPageMetadata({
    title: isEn ? lesson.title_en : lesson.title_vi,
    description: isEn ? "Practice IELTS dictation and shadowing with sentence-by-sentence audio." : "Luyện nghe chép chính tả và Shadowing theo từng câu.",
    pathname: dictationLessonHref(lesson.slug),
    seoMeta: lesson.seo_meta,
  });
}

export default async function DictationPage({ searchParams }: PageProps) {
  const [locale, params, lessons] = await Promise.all([getLocale(), searchParams, getDictationLessons()]);
  const mode = params.mode === "shadowing" ? "shadowing" : "dictation";
  if (!params.lesson) permanentRedirect(listeningHubHref(mode));
  const lesson = lessons.find((item) => item.slug === params.lesson && item.sentences.length);
  if (!lesson) notFound();
  const isEn = locale === "en";
  const title = isEn ? lesson.title_en : lesson.title_vi;
  const hub = isEn ? "Listening Practice" : "Luyện nghe";
  const breadcrumb = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: hub, pathname: listeningHubHref() },
    { name: title, pathname: dictationLessonHref(lesson.slug) },
  ]);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }} />
      <Link href={listeningHubHref(mode)} className="text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-300">← {hub}</Link>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <DictationClient lessons={lessons.filter((item) => item.sentences.length)} initialSlug={lesson.slug} initialMode={mode} />
    </div>
  );
}
