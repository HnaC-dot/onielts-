import { onieFeatureText, onieSeo } from "@/lib/onie-copy";
import { hideFromPublicNavigation } from "@/lib/public-navigation";
import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { BookOpenCheck, CheckCircle2, HeartHandshake, Mail, Scale, ShieldCheck } from "lucide-react";
import { getStaticPageBySlug } from "@/lib/site-content";
import { buildBreadcrumbJsonLd, getAppBaseUrl, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { renderBlogContentToSafeHtml } from "@/lib/sanitize";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PublicBreadcrumb, PublicPageShell } from "@/components/public/page-shell";

export async function generateMetadata() {
  const page = await getStaticPageBySlug("about", false);
  return buildPublicPageMetadata({
    title: page?.title_vi || "Giới thiệu về Ôn IELTS",
    description:
      onieFeatureText(page?.seo_meta?.metaDescription) ||
      "Ôn IELTS (onielts.vn) — Nền tảng luyện thi IELTS chuẩn máy tính cho người học Việt Nam với giải thích song ngữ Việt–Anh, kiểm duyệt học thuật và bảo mật minh bạch.",
    pathname: "/about",
    seoMeta: onieSeo(page?.seo_meta),
    type: "website",
  });
}

export default async function AboutPage() {
  const [locale, cmsPage] = await Promise.all([
    getLocale(),
    getStaticPageBySlug("about", false),
  ]);
  const isEn = locale === "en";
  const baseUrl = getAppBaseUrl();

  const title = cmsPage
    ? isEn
      ? cmsPage.title_en || cmsPage.title_vi
      : cmsPage.title_vi
    : isEn
    ? "About Ôn IELTS"
    : "Giới thiệu về Ôn IELTS";

  const rawBody = cmsPage
    ? isEn
      ? cmsPage.body_en || cmsPage.body_vi
      : cmsPage.body_vi
    : "";
  const safeHtml = rawBody ? renderBlogContentToSafeHtml(onieFeatureText(rawBody), (href) => !hideFromPublicNavigation(href)) : "";

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: title, pathname: "/about" },
  ]);

  const aboutPageJsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: title,
    url: `${baseUrl}/about`,
    inLanguage: isEn ? "en" : "vi",
    dateModified: cmsPage?.updated_at || "2026-12-07T08:00:00.000Z",
    mainEntity: {
      "@type": "EducationalOrganization",
      name: "Ôn IELTS",
      url: baseUrl,
      email: "support@onielts.vn",
      logo: `${baseUrl}/apple-icon.png`,
    },
  };

  return (
    <PublicPageShell width="medium" pattern="editorial">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(aboutPageJsonLd) }}
      />

      <PublicBreadcrumb
        items={[
          { label: isEn ? "Home" : "Trang chủ", href: "/" },
          { label: title },
        ]}
      />

      <div className="max-w-3xl space-y-4">
        <h1 className="ht-pages-h1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          {title}
        </h1>
        <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
          {isEn
            ? "Onie is the AI study assistant on Ôn IELTS. It gives you feedback on your writing, speaking and pronunciation."
            : "Onie là trợ lý AI của Ôn IELTS, giúp bạn sửa bài viết, luyện nói và cải thiện phát âm."}
        </p>
        {safeHtml ? (
          <div
            data-heading-scope="pages"
            className="cms-richtext prose prose-slate max-w-none text-base leading-relaxed text-slate-600 dark:prose-invert dark:text-slate-300"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        ) : (
          <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? "Ôn IELTS (onielts.vn) was created to make structured computer-delivered IELTS preparation accessible to every Vietnamese learner, pairing 4-skill practice rooms with bilingual explanations and study tools from Onie."
              : "Ôn IELTS (onielts.vn) ra đời với sứ mệnh giúp mọi học sinh, sinh viên và người đi làm Việt Nam tiếp cận lộ trình ôn thi IELTS chuẩn máy tính bài bản, giải thích song ngữ chi tiết và công cụ hỗ trợ học tập từ Onie."}
          </p>
        )}
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <Card className="p-6 space-y-3">
          <BookOpenCheck className="h-7 w-7 text-emerald-600" />
          <h2 className="ht-pages-h2 text-lg font-bold">
            {isEn ? "Academic Review & Bilingual Explanations" : "Biên soạn & Kiểm duyệt học thuật"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Every Reading and Listening question is paired with Vietnamese–English explanations, passage evidence locators, and question-type mistake analytics tailored to Vietnamese learners."
              : "Hệ thống lời giải thích song ngữ Việt–Anh, chỉ dẫn trích dẫn trực tiếp trong bài đọc/transcript và hướng dẫn chiến thuật dạng bài được biên soạn theo đặc thù người học Việt Nam."}
          </p>
        </Card>
        <Card className="p-6 space-y-3">
          <ShieldCheck className="h-7 w-7 text-emerald-600" />
          <h2 className="ht-pages-h2 text-lg font-bold">
            {isEn ? "Private & Transparent" : "Riêng tư & Minh bạch"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Your essays and recordings stay private by default on both Free and Premium, Onie AI’s scores are clearly labeled as reference estimates, and Premium plans are one-time VietQR payments with zero auto-renewals and a 24-hour refund policy."
              : "Bài viết và bản ghi âm luôn riêng tư mặc định cho cả tài khoản Free lẫn Premium, điểm do trợ lý AI Onie chấm chỉ để tham khảo, gói Premium thanh toán 1 lần qua VietQR không tự gia hạn và hỗ trợ hoàn tiền trong 24h."}
          </p>
        </Card>
        <Card className="p-6 space-y-3">
          <HeartHandshake className="h-7 w-7 text-emerald-600" />
          <h2 className="ht-pages-h2 text-lg font-bold">
            {isEn ? "Built for Daily Consistency" : "Thiết kế cho sự bền bỉ mỗi ngày"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Daily Exams, Streak Leaderboards, and highlight-to-save Flashcards turn small daily habits into steady band score progress."
              : "Đề thi mỗi ngày, bảng xếp hạng chuỗi ngày học (streak) và lưu Flashcard tức thì giúp duy trì thói quen 20–30 phút mỗi ngày."}
          </p>
        </Card>
      </div>

      {/* E-E-A-T Editorial Standards, Copyright & Contact Card */}
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <Scale className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Independence & Copyright Compliance" : "Độc lập thương hiệu & Bản quyền DMCA"}
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isEn
              ? "Ôn IELTS (onielts.vn) is an independent self-study platform and is NOT affiliated with or endorsed by the British Council, IDP Education, Cambridge Assessment English, or Cambridge University Press. IELTS® is a registered trademark of its respective owners."
              : "Ôn IELTS (onielts.vn) là nền tảng tự học độc lập, KHÔNG liên kết hay được tài trợ bởi British Council, IDP Education, Cambridge Assessment English hay Cambridge University Press. IELTS® là nhãn hiệu đã đăng ký của các tổ chức sở hữu tương ứng."}
          </p>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            <Link href="/legal/dmca" className="text-emerald-700 hover:underline dark:text-emerald-400">
              {isEn ? "Copyright & DMCA Policy →" : "Chính sách bản quyền & DMCA →"}
            </Link>
            <Link href="/legal/privacy" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
              {isEn ? "Privacy Policy" : "Chính sách bảo mật"}
            </Link>
            <Link href="/legal/terms" className="text-slate-600 hover:text-emerald-700 hover:underline dark:text-slate-300">
              {isEn ? "Terms of Service" : "Điều khoản sử dụng"}
            </Link>
          </div>
        </Card>

        <Card className="p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
            <Mail className="h-5 w-5" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Editorial & Learner Support Contact" : "Thông tin liên hệ & Hỗ trợ học viên"}
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isEn
              ? "Have a question about an answer explanation, your account, a payment, or copyright? Contact the Ôn IELTS team."
              : "Cần góp ý đáp án, hỗ trợ kỹ thuật, tra soát thanh toán hoặc thông báo bản quyền? Hãy liên hệ đội ngũ Ôn IELTS."}
          </p>
          <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
            <li>
              Email:{" "}
              <a href="mailto:support@onielts.vn" className="font-bold text-emerald-700 hover:underline dark:text-emerald-400">
                support@onielts.vn
              </a>
            </li>
            <li>
              Website:{" "}
              <span className="font-semibold">https://onielts.vn</span>
            </li>
            <li>
              {isEn ? "Response time: within 24 business hours." : "Thời gian phản hồi: trong vòng 24 giờ làm việc."}
            </li>
          </ul>
          <Link href="/contact" className="inline-block text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            {isEn ? "Open Contact Form →" : "Gửi tin nhắn qua trang Liên hệ →"}
          </Link>
        </Card>
      </div>

      <Card className="p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {isEn ? "Ready to check your current band?" : "Sẵn sàng kiểm tra trình độ hiện tại?"}
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? "Start with a free computer-delivered practice test or compute your target score."
              : "Bắt đầu ngay với đề thi thử miễn phí chuẩn máy tính hoặc công cụ tính điểm Band."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/tests"><Button className="min-h-11">{isEn ? "Practice Tests" : "Làm đề thi"}</Button></Link>
          <Link href="/band-calculator"><Button variant="outline" className="min-h-11">{isEn ? "Band Calculator" : "Tính điểm Band"}</Button></Link>
        </div>
      </Card>
    </PublicPageShell>
  );
}
