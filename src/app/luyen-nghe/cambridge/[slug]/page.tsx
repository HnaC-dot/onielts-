import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import {
  buildCambridgeDictationParts,
  parseCambridgeDictationMeta,
  parseCambridgePartParam,
} from "@/lib/cambridge-dictation";
import { getIeltsTestBySlug } from "@/lib/db";
import {
  cambridgeDictationHref,
  LISTENING_HUB,
  listeningHubHref,
} from "@/lib/public-navigation";
import { buildBreadcrumbJsonLd, getAppBaseUrl, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { CambridgeDictationPlayer } from "@/components/dictation/cambridge-dictation-player";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ part?: string | string[] }>;
}) {
  const [{ slug }, query, locale] = await Promise.all([
    params,
    searchParams,
    getLocale(),
  ]);
  const test = await getIeltsTestBySlug(slug, false);
  const meta = test ? parseCambridgeDictationMeta(test) : null;
  if (!test || !meta) {
    return buildPublicPageMetadata({
      title: "Chép chính tả Cambridge IELTS",
      description: "Luyện nghe chép chính tả từng câu bộ đề Cambridge IELTS 10–21 miễn phí.",
      pathname: listeningHubHref("cambridge"),
    });
  }

  const isEn = locale === "en";
  const partNumber = parseCambridgePartParam(query.part);
  const titleBase = isEn ? test.title_en || test.title_vi : test.title_vi || test.title_en;

  return buildPublicPageMetadata({
    title: isEn
      ? `${titleBase} — Sentence-by-Sentence Listening Dictation`
      : `Nghe chép chính tả ${titleBase} (Part 1–4) — Miễn phí`,
    description: isEn
      ? `Practice free full sentence-by-sentence IELTS Listening dictation for ${titleBase} (${meta.bookLabel} ${meta.testLabel}, Part ${partNumber}) with synced R2 audio, instant grading, IPA lookup, and Vietnamese translation.`
      : `Luyện nghe chép chính tả từng câu miễn phí trọn bộ ${titleBase} (${meta.bookLabel} ${meta.testLabel}, Part 1–4) có audio gốc chuẩn, tự dừng cuối câu, chấm lỗi từng từ, dịch tiếng Việt và tra IPA.`,
    pathname: cambridgeDictationHref(test.slug),
    keywords: [
      `nghe chép chính tả ${meta.bookLabel}`,
      `chép chính tả ${meta.bookLabel} ${meta.testLabel}`,
      "chép chính tả Cambridge IELTS Listening",
      "luyện nghe chép chính tả IELTS miễn phí",
    ],
    type: "article",
  });
}

export default async function CambridgeDictationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ part?: string | string[] }>;
}) {
  const [{ slug }, query, locale, user] = await Promise.all([
    params,
    searchParams,
    getLocale(),
    getCurrentUser().catch(() => null),
  ]);

  const test = await getIeltsTestBySlug(slug, false);
  const meta = test ? parseCambridgeDictationMeta(test) : null;
  if (!test || !meta) {
    notFound();
  }

  const parts = buildCambridgeDictationParts(test);
  if (parts.length === 0) {
    notFound();
  }

  const initialPartNumber = parseCambridgePartParam(query.part);
  const isEn = locale === "en";
  const displayTitle = isEn
    ? test.title_en || test.title_vi
    : test.title_vi || test.title_en;

  const pathname = cambridgeDictationHref(test.slug);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "Listening Dictation" : "Luyện nghe chép chính tả", pathname: LISTENING_HUB },
    { name: "Cambridge IELTS 10–21", pathname: listeningHubHref("cambridge") },
    { name: displayTitle, pathname },
  ]);

  const learningResourceJsonLd = {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: isEn
      ? `${displayTitle} — Listening Dictation`
      : `Nghe chép chính tả ${displayTitle}`,
    description: isEn
      ? `Free sentence-by-sentence IELTS Listening dictation for ${displayTitle} across all ${parts.length} parts.`
      : `Luyện nghe chép chính tả từng câu miễn phí trọn bộ ${displayTitle} đầy đủ ${parts.length} Part.`,
    url: new URL(pathname, getAppBaseUrl()).href,
    inLanguage: "en",
    isAccessibleForFree: true,
    educationalUse: "Listening Dictation Practice",
  };

  return (
    <PublicPageShell pattern="catalog">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd([breadcrumbJsonLd, learningResourceJsonLd]),
        }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          {
            label: isEn ? "Listening Dictation" : "Chép chính tả",
            href: LISTENING_HUB,
          },
          {
            label: "Cambridge 10–21",
            href: listeningHubHref("cambridge"),
          },
          { label: `${meta.bookLabel} · ${meta.testLabel}` },
        ]}
        ariaLabel={isEn ? "Breadcrumb" : "Đường dẫn"}
      />

      <CambridgeDictationPlayer
        testSlug={test.slug}
        testTitleVi={test.title_vi}
        testTitleEn={test.title_en}
        meta={meta}
        parts={parts}
        initialPartNumber={initialPartNumber}
        isAuthenticated={Boolean(user)}
        ownerId={user?.id ?? null}
      />
    </PublicPageShell>
  );
}
