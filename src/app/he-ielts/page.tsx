import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight, CheckCircle2, HelpCircle } from "lucide-react";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { IELTS_PERSONAS } from "@/lib/ielts-persona";
import { HeIeltsQuizClient } from "@/components/he-ielts-quiz-client";
import { Card } from "@/components/ui/card";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Mini-test 90 giây: Bạn thuộc hệ người ôn IELTS nào?",
    description:
      "Làm nhanh 6 câu hỏi 90 giây miễn phí không cần đăng nhập (bẫy Reading TFNG, nâng cấp Band 8.0 & thói quen học) để khám phá hệ ôn IELTS của bạn và nhận ảnh Story 9:16.",
    pathname: "/he-ielts",
    type: "website",
    keywords: [
      "bạn thuộc hệ người ôn IELTS nào",
      "test hệ IELTS",
      "mini test IELTS 90 giây",
      "kiểm tra điểm mù IELTS",
      "lộ trình tự học IELTS",
    ],
  });
}

export default async function HeIeltsPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const [locale, resolvedParams] = await Promise.all([getLocale(), searchParams]);
  const isEn = locale === "en";
  const personas = Object.values(IELTS_PERSONAS);

  const faqs = isEn
    ? [
        {
          question: "Do I need an account to take the 90-second IELTS Archetype Quiz?",
          answer:
            "No. All 6 questions run instantly in your browser with zero sign-in required, and you can download your 9:16 Story result card for free.",
        },
        {
          question: "What does the IELTS Learner Archetype Quiz measure?",
          answer:
            "It tests three real exam dimensions: spotting IELTS Reading TRUE/FALSE/NOT GIVEN traps, upgrading Band 5.5 sentences into Band 8.0 academic phrasing, and your daily study habits.",
        },
        {
          question: "How should I use my archetype result to raise my IELTS Band?",
          answer:
            "Each of the 5 archetypes highlights your specific blind spot — such as extreme qualifiers in Reading, literal translation in Writing, or late-night cramming without spaced repetition — and links directly to matching practice rooms on Ôn IELTS.",
        },
      ]
    : [
        {
          question: "Làm mini-test hệ ôn IELTS 90 giây có cần đăng nhập không?",
          answer:
            "Không cần. Cả 6 câu hỏi chạy trực tiếp trên trình duyệt hoàn toàn miễn phí, không cần tạo tài khoản và bạn có thể tải ngay thẻ kết quả Story 9:16.",
        },
        {
          question: "Bài test 90 giây kiểm tra những kỹ năng nào?",
          answer:
            "Bài test đánh giá 3 khía cạnh thực chiến: khả năng né bẫy TRUE/FALSE/NOT GIVEN trong IELTS Reading, phản xạ nâng cấp câu Band 5.5 lên Band 8.0 (Writing/Speaking), và thói quen tự học hằng ngày.",
        },
        {
          question: "Kết quả hệ ôn IELTS giúp tăng điểm Band thế nào?",
          answer:
            "Mỗi hệ trong 5 nhóm tính cách ôn thi đều chỉ rõ điểm mù lớn nhất (ví dụ hay sập bẫy từ giới hạn, dịch word-by-word hoặc học dồn khuya không lặp lại ngắt quãng) kèm lối tắt vào đúng phòng luyện đề phù hợp trên Ôn IELTS.",
        },
      ];

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    {
      name: isEn ? "90s IELTS Archetype Quiz" : "Mini-test Hệ ôn IELTS 90 giây",
      pathname: "/he-ielts",
    },
  ]);
  const faqJsonLd = buildFaqPageJsonLd(faqs);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      <div className="text-center space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
          {isEn ? "90-Second Free Quiz · No Sign-In" : "Mini-test 90 giây · Không cần đăng nhập"}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? "Which IELTS Learner Archetype Are You?"
            : "Bạn thuộc hệ người ôn IELTS nào?"}
        </h1>
        <p className="mx-auto max-w-xl text-sm sm:text-base text-slate-600 dark:text-slate-400">
          {isEn
            ? "Answer 6 quick questions (2 Reading TFNG traps, 2 Band 8.0 upgrades, 2 real study habits) to reveal your archetype and get a shareable 9:16 Story card."
            : "Trả lời nhanh 6 câu (2 bẫy Reading TFNG, 2 câu nâng Band 8.0, 2 thói quen học) để Onie bắt mạch điểm mù và tặng thẻ Story 9:16 siêu chất."}
        </p>
      </div>

      <HeIeltsQuizClient invitedByPersona={resolvedParams.ref ?? null} />

      <section className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          {isEn
            ? "What This 90-Second IELTS Diagnostic Checks"
            : "Mini-test 90 giây đánh giá những gì?"}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {(isEn
            ? [
                {
                  title: "2 Reading TFNG Traps",
                  body: "Spot extreme qualifiers (only, exclusively, rarely) and distinguish FALSE from NOT GIVEN under time pressure.",
                },
                {
                  title: "2 Band 5.5 → 8.0 Upgrades",
                  body: "Test your instinct for natural academic collocations instead of word-by-word translations.",
                },
                {
                  title: "2 Real Study Habits",
                  body: "Map your actual study schedule to sustainable spaced repetition and exam-room pacing.",
                },
              ]
            : [
                {
                  title: "2 bẫy Reading TFNG kinh điển",
                  body: "Kiểm tra phản xạ nhận diện từ giới hạn (only, rarely, exclusively) và phân biệt FALSE với NOT GIVEN.",
                },
                {
                  title: "2 câu nâng Band 5.5 → 8.0",
                  body: "Đo độ tự nhiên khi chọn collocation học thuật thay cho lối dịch word-by-word dễ kẹt Band 6.0.",
                },
                {
                  title: "2 thói quen tự học thực tế",
                  body: "Nhận diện nhịp học thực tế để gợi ý phương pháp ôn tập và phân bổ thời gian phòng thi phù hợp.",
                },
              ]
          ).map((item) => (
            <Card key={item.title} className="p-4 space-y-1.5">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                {item.title}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.body}
              </p>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          {isEn
            ? "5 Common IELTS Learner Archetypes & Their Blind Spots"
            : "5 hệ người ôn IELTS phổ biến & điểm mù cần gỡ"}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {personas.map((persona) => {
            const isDisallowed = persona.ctaHref === "/flashcards";
            return (
              <Card key={persona.id} className="flex flex-col justify-between p-5 space-y-3">
                <div className="space-y-2">
                  <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {isEn ? persona.badgeEn : persona.badgeVi}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {isEn ? persona.titleEn : persona.titleVi}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {isEn ? persona.taglineEn : persona.taglineVi}
                  </p>
                  <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                    <strong className="font-semibold">
                      {isEn ? "Blind spot: " : "Điểm mù: "}
                    </strong>
                    {isEn ? persona.blindSpotEn : persona.blindSpotVi}
                  </p>
                </div>
                <Link
                  href={persona.ctaHref}
                  rel={isDisallowed ? "nofollow" : undefined}
                  prefetch={false}
                  className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  {isEn ? persona.ctaLabelEn : persona.ctaLabelVi}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="inline-flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
          <HelpCircle className="h-5 w-5 text-emerald-600" />
          {isEn ? "Frequently Asked Questions" : "Câu hỏi thường gặp"}
        </h2>
        <div className="space-y-2.5">
          {faqs.map((faq) => (
            <Card key={faq.question} className="p-4 space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {faq.question}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {faq.answer}
              </p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
