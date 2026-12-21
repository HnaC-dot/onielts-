import React from "react";
import Link from "next/link";
import { getLocale } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { getBandConversionTables } from "@/lib/db";
import { normalizeBandConversionRows } from "@/lib/band-calculator";
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  buildWebApplicationJsonLd,
  serializeJsonLd,
} from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { LISTENING_TESTS_HUB, READING_TESTS_HUB } from "@/lib/public-navigation";
import { BandCalculatorClient } from "@/components/band-calculator-client";
import { Card } from "@/components/ui/card";

export async function generateMetadata() {
  return buildPublicPageMetadata({
    title: "Công cụ Tính điểm Band IELTS Online 2026 (Overall & 40 câu)",
    description:
      "Công cụ tính điểm Band IELTS Online miễn phí: tự động tính Overall 4 kỹ năng (làm tròn .25/.75), quy đổi 0–40 câu Reading & Listening, tính điểm Writing & One Skill Retake.",
    pathname: "/band-calculator",
    keywords: [
      "công cụ tính điểm IELTS",
      "IELTS Band Calculator",
      "tính điểm IELTS online",
      "tính điểm Overall IELTS",
      "quy đổi 40 câu IELTS Reading Listening",
      "tính điểm Writing Task 1 Task 2",
    ],
    type: "website",
  });
}

export default async function BandCalculatorPage() {
  const [locale, rawRows] = await Promise.all([
    getLocale(),
    getBandConversionTables(),
  ]);
  const rows = normalizeBandConversionRows(rawRows);
  const isEn = locale === "en";

  const listeningRows = rows
    .filter((r) => r.skill === "listening")
    .sort((a, b) => b.max_raw - a.max_raw);
  const academicRows = rows
    .filter((r) => r.skill === "reading_academic")
    .sort((a, b) => b.max_raw - a.max_raw);
  const generalRows = rows
    .filter((r) => r.skill === "reading_general")
    .sort((a, b) => b.max_raw - a.max_raw);

  const faqs = isEn
    ? [
        {
          question: "How does IELTS Overall Band rounding work?",
          answer:
            "IELTS averages your four skill scores (Listening, Reading, Writing, Speaking) and rounds to the nearest 0.5: averages ending in .25 round up to .5 (e.g., 6.25 → 6.5), averages ending in .75 round up to the next whole band (e.g., 6.75 → 7.0), while .125 and .625 round down.",
        },
        {
          question: "How many correct answers do I need for Band 7.0 in IELTS Reading and Listening?",
          answer:
            "For Band 7.0, you typically need 30–32 out of 40 correct answers in IELTS Listening and IELTS Academic Reading, or 34–35 out of 40 in IELTS General Training Reading.",
        },
        {
          question: "How is IELTS Writing Overall calculated from Task 1 and Task 2?",
          answer:
            "Task 2 carries twice the weight of Task 1. The formula is (Task 1 + 2 × Task 2) / 3, rounded to the nearest 0.5 band.",
        },
      ]
    : [
        {
          question: "Quy tắc làm tròn điểm Overall IELTS 0.25 và 0.75 như thế nào?",
          answer:
            "Điểm Overall IELTS là trung bình cộng 4 kỹ năng (Listening, Reading, Writing, Speaking) làm tròn đến 0.5 gần nhất: đuôi .25 làm tròn lên .5 (VD: 6.25 → 6.5), đuôi .75 làm tròn lên số nguyên tiếp theo (VD: 6.75 → 7.0), còn .125 và .625 làm tròn xuống.",
        },
        {
          question: "Đúng bao nhiêu câu được 7.0 IELTS Reading và Listening?",
          answer:
            "Để đạt Band 7.0, thí sinh cần đạt khoảng 30–32/40 câu đúng ở IELTS Listening và IELTS Reading Academic. Với IELTS Reading General Training, mức Band 7.0 yêu cầu 34–35/40 câu đúng.",
        },
        {
          question: "Điểm IELTS Writing được tính theo tỷ trọng Task 1 và Task 2 ra sao?",
          answer:
            "Writing Task 2 chiếm trọng số gấp đôi Task 1 (2/3 tổng điểm Writing). Công thức chuẩn là (Task 1 + 2 × Task 2) / 3, sau đó làm tròn về bậc 0.5 gần nhất.",
        },
      ];

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: isEn ? "Home" : "Trang chủ", pathname: "/" },
    { name: isEn ? "IELTS Band Calculator" : "Tính điểm Band IELTS", pathname: "/band-calculator" },
  ]);
  const appJsonLd = buildWebApplicationJsonLd({
    name: isEn ? "IELTS Band Score Calculator — Ôn IELTS" : "Công cụ tính điểm Band IELTS — Ôn IELTS",
    description: isEn
      ? "Free IELTS Band Score Calculator for Overall, Listening, Academic & General Reading, Writing, and Speaking."
      : "Công cụ tính điểm Band IELTS miễn phí cho Overall, Listening, Reading (Academic & General), Writing và Speaking.",
    pathname: "/band-calculator",
  });
  const faqJsonLd = buildFaqPageJsonLd(faqs);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(appJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />

      <div>
        <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-emerald-700 hover:underline">
            {isEn ? "Home" : "Trang chủ"}
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {isEn ? "Band Calculator" : "Tính điểm Band IELTS"}
          </span>
        </nav>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {isEn
            ? "IELTS Band Score Calculator Online (2026)"
            : "Công cụ Tính điểm Band IELTS Online (Overall & 40 câu)"}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "Instantly calculate Overall, Listening, Academic & General Reading, Writing (1/3 + 2/3), and Speaking bands with official IELTS rounding."
            : "Nhập điểm 4 kỹ năng hoặc số câu đúng (0–40) để tính nhanh Band Overall, Reading, Listening, Writing (tỷ trọng 1/3 – 2/3) và One Skill Retake theo chuẩn IDP & British Council."}
        </p>
      </div>

      <BandCalculatorClient conversionRows={rows} />

      {/* SSR-visible IELTS Band Conversion Tables for SEO & Quick Reference */}
      <section aria-labelledby="band-tables-heading" className="space-y-4">
        <div>
          <h2 id="band-tables-heading" className="text-xl font-bold text-slate-900 dark:text-white">
            {isEn
              ? "Official IELTS Raw Score (0–40) to Band Conversion Tables"
              : "Bảng quy đổi số câu đúng (0–40) sang Band điểm IELTS"}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {isEn
              ? "Reference thresholds for IELTS Listening, Academic Reading, and General Training Reading."
              : "Bảng đối chiếu nhanh số câu trả lời đúng sang thang điểm 0.0 – 9.0 cho IELTS Listening, Reading Academic và Reading General Training."}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              title: isEn ? "IELTS Listening (0–40)" : "IELTS Listening (0–40 câu)",
              items: listeningRows,
              href: LISTENING_TESTS_HUB,
              cta: isEn ? "Practise Listening Tests →" : "Luyện đề Listening →",
            },
            {
              title: isEn ? "Academic Reading (0–40)" : "Reading Academic (0–40 câu)",
              items: academicRows,
              href: READING_TESTS_HUB,
              cta: isEn ? "Practise Reading Tests →" : "Luyện đề Reading →",
            },
            {
              title: isEn ? "General Reading (0–40)" : "Reading General (0–40 câu)",
              items: generalRows,
              href: "/tests?skill=reading&module=general",
              cta: isEn ? "General Reading Tests →" : "Xem đề Reading General →",
            },
          ].map((table) => (
            <Card key={table.title} className="flex flex-col justify-between p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {table.title}
                </h3>
                <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2">{isEn ? "Correct" : "Số câu đúng"}</th>
                        <th className="px-3 py-2">Band</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {table.items.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3 py-1.5 text-slate-700 dark:text-slate-300">
                            {r.min_raw === r.max_raw ? `${r.min_raw}` : `${r.min_raw} – ${r.max_raw}`}
                          </td>
                          <td className="px-3 py-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                            {Number(r.band_score).toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <Link
                href={table.href}
                rel={table.href.includes("?") ? "nofollow" : undefined}
                prefetch={false}
                className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {table.cta}
              </Link>
            </Card>
          ))}
        </div>
      </section>

      {/* Quick Real-World Calculation Presets for Long-Tail Tool Queries */}
      <section aria-labelledby="band-presets-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="band-presets-heading" className="text-xl font-bold text-slate-900 dark:text-white">
              {isEn
                ? "Common IELTS Overall & Raw-Score Scenarios"
                : "Ví dụ tính điểm Band IELTS phổ biến (Tra cứu nhanh)"}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn
                ? "See how official .25 and .75 rounding boosts your Overall score—especially when Reading and Listening lift Writing or Speaking."
                : "Đối chiếu nhanh các tổ hợp điểm 4 kỹ năng thường gặp nhất và cách dùng Reading/Listening kéo Overall lên 6.5 hoặc 7.0."}
            </p>
          </div>
          <Link
            href="/blog/cach-tinh-diem-band-ielts-chuan-2026"
            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            {isEn ? "Read full IELTS scoring guide →" : "Đọc chi tiết quy tắc tính điểm IELTS 2026 →"}
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(isEn
            ? [
                {
                  combo: "L 6.5 · R 6.5 · W 6.0 · S 6.0",
                  avg: "6.25",
                  result: "Overall 6.5",
                  note: ".25 rounds UP to .5 — total 25.0 is enough for 6.5.",
                },
                {
                  combo: "L 7.5 · R 7.5 · W 6.0 · S 6.0",
                  avg: "6.75",
                  result: "Overall 7.0",
                  note: ".75 rounds UP to 7.0 — total 27.0 secures Band 7.0.",
                },
                {
                  combo: "30 / 40 Correct Answers",
                  avg: "Academic vs General",
                  result: "7.0 (Ac) · 6.0 (GT)",
                  note: "30/40 yields Band 7.0 in Listening & Academic Reading, 6.0 in General Reading.",
                },
                {
                  combo: "Writing T1 6.0 · T2 7.0",
                  avg: "(6 + 2×7) / 3 = 6.67",
                  result: "Writing 6.5",
                  note: "Task 2 carries double weight; prioritize Task 2 to jump 0.5–1.0 band.",
                },
              ]
            : [
                {
                  combo: "L 6.5 · R 6.5 · W 6.0 · S 6.0",
                  avg: "TB 6.25",
                  result: "Overall 6.5",
                  note: "Đuôi .25 làm tròn LÊN .5 — chỉ cần tổng 25.0 điểm 4 kỹ năng là đạt 6.5.",
                },
                {
                  combo: "L 7.5 · R 7.5 · W 6.0 · S 6.0",
                  avg: "TB 6.75",
                  result: "Overall 7.0",
                  note: "Đuôi .75 làm tròn LÊN 7.0 — đẩy Reading & Listening 7.5 giúp gánh W/S 6.0.",
                },
                {
                  combo: "Đúng 30 / 40 câu",
                  avg: "Academic vs General",
                  result: "7.0 (Ac) · 6.0 (GT)",
                  note: "30/40 câu đạt 7.0 ở Listening & Reading Academic, nhưng chỉ 6.0 ở Reading General.",
                },
                {
                  combo: "Writing T1 6.0 · T2 7.0",
                  avg: "(6 + 2×7) ÷ 3 = 6.67",
                  result: "Writing 6.5",
                  note: "Task 2 chiếm 2/3 trọng số — tập trung nâng Task 2 lên 7.5 giúp Writing đạt 7.0.",
                },
              ]
          ).map((item) => (
            <Card key={item.combo} className="p-4 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {item.combo}
              </p>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                  {item.result}
                </span>
                <span className="text-[11px] font-medium text-slate-500">{item.avg}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.note}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* Visible FAQ section matching FAQPage JSON-LD */}
      <section aria-labelledby="band-faq-heading" className="space-y-4">
        <h2 id="band-faq-heading" className="text-xl font-bold text-slate-900 dark:text-white">
          {isEn ? "Frequently Asked Questions about IELTS Band Scores" : "Câu hỏi thường gặp về cách tính điểm IELTS"}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {faqs.map((faq) => (
            <Card key={faq.question} className="p-5 space-y-2">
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

      {/* Internal Linking CTA strip to 4 skills + Blog */}
      <Card className="p-6 bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Ready to test your real IELTS Band?" : "Kiểm tra trình độ thực tế bằng đề thi IELTS chuẩn máy tính"}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isEn
                ? "Try full 40-question Reading & Listening tests with instant Band conversion and bilingual explanations."
                : "Làm thử ngay kho đề Cambridge IELTS, Forecast 2026 đầy đủ 40 câu có chấm điểm Band tự động và giải thích chi tiết."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={READING_TESTS_HUB}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              IELTS Reading
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href={LISTENING_TESTS_HUB}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
            >
              IELTS Listening
            </Link>
            <Link
              href="/writing"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              IELTS Writing
            </Link>
            <Link
              href="/speaking"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              IELTS Speaking
            </Link>
            <Link
              href="/blog/de-thi-ielts-writing-forecast-2026-va-bai-mau"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {isEn ? "Forecast 2026" : "Forecast Quý 3 2026"}
            </Link>
            <Link
              href="/blog/cach-tinh-diem-band-ielts-chuan-2026"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {isEn ? "Scoring Guide" : "Hướng dẫn tính Band"}
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
