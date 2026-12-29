import React from "react";
import { getLocale } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth";
import { FREE_LIMITS } from "@/lib/usage-limits";
import { availablePlans, hasDailyCount } from "@/lib/premium-offer";
import { getStorefrontPlans, getPromoBanner } from "@/lib/db";
import { getPublicFaqs, getServerNowMs } from "@/lib/site-content";
import { buildFaqPageJsonLd, serializeJsonLd } from "@/lib/seo";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { demoEnabled } from "@/content/demo/writing";
import { PricingDemoLink } from "@/components/demo/writing-preview";
import { PricingClient } from "@/components/pricing-client";
import { Card } from "@/components/ui/card";
import { PublicPageShell } from "@/components/public/page-shell";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const planCount = availablePlans(await getStorefrontPlans()).length;
  return buildPublicPageMetadata({
    title: "Bảng giá gói Ôn IELTS Premium (Thanh toán 1 lần qua VietQR)",
    description: `So sánh ${planCount ? planCount + " " : ""}gói Ôn IELTS Premium. Chấm Writing và Speaking với Onie theo hạn mức mỗi ngày. Thanh toán một lần qua VietQR, không tự động gia hạn.`,
    pathname: "/pricing",
    type: "website",
  });
}

export default async function PricingPage({ searchParams }: {
  searchParams: Promise<{ plan?: string | string[] }>;
}) {
  const serverNowMs = getServerNowMs();
  const [locale, user, activePlans, banner, allFaqs, params] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    getStorefrontPlans(),
    getPromoBanner(),
    getPublicFaqs(),
    searchParams,
  ]);
  const isEn = locale === "en";
  const plans = availablePlans(activePlans).map(plan => ({
    ...plan,
    features_vi: plan.features_vi.filter(text => !hasDailyCount(text)),
    features_en: plan.features_en.filter(text => !hasDailyCount(text)),
  }));
  const requested = typeof params.plan === "string" ? params.plan : undefined;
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
    <PublicPageShell width="medium" pattern="editorial">
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
        />
      )}

      <div className="text-center max-w-2xl mx-auto space-y-2.5">
        <h1 className="ht-pages-h1 text-balance text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          {isEn
            ? "Choose your Premium plan"
            : "Chọn gói Ôn IELTS Premium"}
        </h1>
        <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
          {isEn
            ? "Practise Writing and Speaking daily with feedback from Onie AI. One-time VietQR payment, no auto-renewal, 24h refund policy."
            : "Luyện Writing và Speaking mỗi ngày với góp ý từ trợ lý AI Onie. Thanh toán 1 lần qua VietQR, không tự gia hạn, hoàn tiền trong 24h."}
        </p>
      </div>

      <PricingClient
        key={requested ?? "default"}
        plans={plans}
        requestedPlan={requested}
        banner={banner}
        user={user && { id: user.id, isPremium: user.isPremium, premium_expires_at: user.premium_expires_at }}
        serverNowMs={serverNowMs}
      >
        <PricingComparison isEn={isEn} />
        {demoEnabled() && <PricingDemoLink en={isEn} />}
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
    </PublicPageShell>
  );
}

function PricingComparison({ isEn }: { isEn: boolean }) {
  const basic = isEn ? "Basic access" : "Cơ bản";
  const more = isEn ? "Higher daily limit" : "Thêm lượt mỗi ngày";
  const refreshed = isEn ? "Resets daily" : "Cấp lượt mỗi ngày";
  const perMonth = (n: number) => isEn ? `${n} / month` : `${n} lượt/tháng`;
  const included = isEn ? "Included" : "Có";
  return (
    <Card id="compare" className="scroll-mt-24 overflow-hidden">
      <div className="border-b border-slate-100 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {isEn ? "Compare Free vs Premium" : "So sánh chi tiết Free và Premium"}
        </h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left text-xs sm:text-sm">
          <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-2.5 sm:px-6 py-3">{isEn ? "Feature" : "Tính năng"}</th>
              <th className="px-2.5 sm:px-6 py-3">Free</th>
              <th className="px-2.5 sm:px-6 py-3 text-emerald-700 dark:text-emerald-400">Premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {[
              [isEn ? "Reading & Listening tests" : "Đề Reading và Listening", included, included],
              [isEn ? "Private submissions by default" : "Bài nộp riêng tư mặc định", included, included],
              [isEn ? "Writing feedback" : "Chấm Writing", perMonth(FREE_LIMITS.writing_eval.limit), refreshed],
              [isEn ? "Speaking feedback" : "Chấm Speaking", perMonth(FREE_LIMITS.speaking_eval.limit), refreshed],
              [isEn ? "Onie tools" : "Công cụ Onie", basic, more],
              [isEn ? "Onie sample answers" : "Onie tạo bài mẫu", basic, more],
              [isEn ? "Conversations with Onie" : "Hội thoại với Onie", basic, more],
            ].map(([feat, freeVal, premVal]) => (
              <tr key={feat}>
                <td className="px-2.5 sm:px-6 py-3.5 font-medium text-slate-800 dark:text-slate-200">{feat}</td>
                <td className="px-2.5 sm:px-6 py-3.5 text-slate-500">{freeVal}</td>
                <td className="px-2.5 sm:px-6 py-3.5 font-bold text-emerald-700 dark:text-emerald-400">{premVal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300 sm:px-6">
        {isEn ? "Each Onie feature has its own usage limit. Premium allowances reset daily."
          : "Mỗi tính năng của Onie có hạn mức riêng. Lượt dùng Premium được cấp lại hằng ngày."}
      </p>
    </Card>
  );
}
