import React from "react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { getPricingPlans, getPromoBanner } from "@/lib/db";
import { getPublicFaqs, getServerNowMs } from "@/lib/site-content";
import { buildFaqPageJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { PricingClient } from "@/components/pricing-client";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const plans = await getPricingPlans(false);
  const planCount = plans.length;
  return buildPublicPageMetadata({
    title: "Bảng giá gói Ôn IELTS Premium (Thanh toán 1 lần qua VietQR)",
    description: `Nâng cấp Ôn IELTS Premium với ${planCount} gói linh hoạt thanh toán 1 lần qua PayOS VietQR, không tự động gia hạn. Không giới hạn chấm AI Writing, Speaking và tạo bài mẫu Band 9.`,
    pathname: "/pricing",
    type: "website",
  });
}

export default async function PricingPage() {
  const serverNowMs = getServerNowMs();
  const [locale, user, activePlans, banner, allFaqs] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    getPricingPlans(false),
    getPromoBanner(),
    getPublicFaqs(),
  ]);
  const isEn = locale === "en";
  const pricingFaqs = allFaqs.filter(
    (f) => f.category === "pricing" || f.category === "general"
  );
  const shownFaqs = (pricingFaqs.length > 0 ? pricingFaqs : allFaqs).slice(0, 6);
  const faqJsonLd =
    shownFaqs.length > 0
      ? buildFaqPageJsonLd(
          shownFaqs.map((f) => ({
            question: isEn ? f.question_en || f.question_vi : f.question_vi,
            answer: isEn ? f.answer_en || f.answer_vi : f.answer_vi,
          }))
        )
      : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 space-y-12">
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
        />
      )}

      <div className="text-center max-w-2xl mx-auto space-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          {isEn
            ? "Simple One-Time Pricing in VND"
            : "Đầu tư một lần — Bứt phá Band IELTS không giới hạn"}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {isEn
            ? "Choose a plan that fits your exam date with instant VietQR activation and zero automatic renewals."
            : "Chọn gói học phù hợp với ngày thi của bạn. Thanh toán một lần, kích hoạt tức thì qua mã VietQR."}
        </p>
      </div>

      <PricingClient
        plans={activePlans}
        banner={banner}
        user={user && { id: user.id, isPremium: user.isPremium, premium_expires_at: user.premium_expires_at }}
        serverNowMs={serverNowMs}
      >
        <PricingComparison isEn={isEn} />
      </PricingClient>

      {shownFaqs.length > 0 && (
        <section className="mx-auto max-w-4xl space-y-4">
          <h2 className="text-center text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isEn ? "Frequently Asked Questions" : "Câu hỏi thường gặp về gói Premium"}
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {shownFaqs.map((f) => (
              <Card key={f.id} className="p-5 space-y-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn ? f.question_en || f.question_vi : f.question_vi}
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {isEn ? f.answer_en || f.answer_vi : f.answer_vi}
                </p>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function PricingComparison({ isEn }: { isEn: boolean }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          {isEn ? "Compare Free vs Premium" : "So sánh chi tiết Free và Premium"}
        </h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-6 py-3">{isEn ? "Feature" : "Tính năng"}</th>
              <th className="px-6 py-3">Free</th>
              <th className="px-6 py-3 text-emerald-700 dark:text-emerald-400">Premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {[
              [isEn ? "All IELTS Reading & Listening Tests" : "Kho đề Reading & Listening chuẩn máy tính", "Đầy đủ", "Đầy đủ"],
              [isEn ? "AI Writing Evaluations" : "Chấm điểm Writing AI (4 tiêu chí + viết lại Band 8+)", "2 lượt / tháng", "Không giới hạn"],
              [isEn ? "AI Speaking Evaluations" : "Chấm điểm Speaking AI (ghi âm Parts 1–3)", "2 lượt / tháng", "Không giới hạn"],
              [isEn ? "General AI Tools & Generators" : "8 Công cụ AI & Tạo bài mẫu Band 9", "Giới hạn theo ngày", "Không giới hạn"],
              [isEn ? "AI Role-play Conversations" : "Hội thoại AI đa chủ đề", "5 lượt / ngày", "Không giới hạn"],
              [isEn ? "Private Essays & Mistake Analytics" : "Bài nộp riêng tư & Phân tích lỗi chuyên sâu", "Cơ bản", "Toàn diện"],
            ].map(([feat, freeVal, premVal]) => (
              <tr key={feat}>
                <td className="px-6 py-3.5 font-medium text-slate-800 dark:text-slate-200">{feat}</td>
                <td className="px-6 py-3.5 text-slate-500">{freeVal}</td>
                <td className="px-6 py-3.5 font-bold text-emerald-700 dark:text-emerald-400">{premVal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
