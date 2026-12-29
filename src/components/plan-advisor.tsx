"use client";

import { useState } from "react";
import type { PricingPlan } from "@/lib/types";
import { recommendPlan, type AppliedPromo } from "@/lib/premium-offer";
import { formatVnd, formatVnDateTime, getVietnamDateString } from "@/lib/utils";
import { trackEvent } from "@/lib/analytics";

interface Props {
  plans: PricingPlan[];
  promo: AppliedPromo | null;
  now: number;
  expiry?: string | null;
  en: boolean;
  disabled: boolean;
  slug: string;
  onSelect: (plan: PricingPlan) => void;
}

export function PlanAdvisor({ plans, promo, now, expiry, en, disabled, slug, onSelect }: Props) {
  const [date, setDate] = useState("");
  const [exam, setExam] = useState("");
  const result = exam ? recommendPlan(plans, promo, exam, now, expiry) : null;
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <form className="flex flex-wrap items-center gap-2.5" onSubmit={event => {
        event.preventDefault();
        if (!date || disabled) return;
        setExam(date);
        const suggestion = recommendPlan(plans, promo, date, now, expiry);
        trackEvent("plan_recommendation", { result: suggestion.kind,
          plan_months: suggestion.kind === "suggested" ? suggestion.plan.duration_months : undefined });
      }}>
        <label htmlFor="exam-date" className="grow text-sm font-semibold text-slate-900 dark:text-white">
          {en ? "When is your IELTS exam?" : "Bạn dự định thi IELTS khi nào?"}
        </label>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <input id="exam-date" required type="date" min={getVietnamDateString(new Date(now))}
            className="min-h-11 min-w-0 max-w-full flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm dark:border-slate-700 dark:bg-slate-950 sm:flex-none"
            value={date} onChange={e => { setDate(e.target.value); setExam(""); }} />
          <button disabled={!date || disabled} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:border-emerald-600 hover:text-emerald-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 cursor-pointer">
            {en ? "Find a plan" : "Gợi ý gói"}
          </button>
        </div>
      </form>
      <div role="status" className="text-sm leading-6 empty:hidden">
        {result?.kind === "invalid" && (en ? "Choose today or a future date." : "Hãy chọn hôm nay hoặc một ngày sắp tới.")}
        {result?.kind === "covered" && (en ? "Your current plan reaches your exam date. Check the expiry time before extending."
          : "Gói hiện tại vẫn còn hiệu lực vào đầu ngày thi. Bạn có thể kiểm tra giờ hết hạn trước khi quyết định gia hạn.")}
        {result?.kind === "later" && (en ? "No single plan reaches that date yet. Keep practising for free and check back closer to your exam."
          : "Chưa có gói nào dùng đến ngày thi nếu mua hôm nay. Bạn có thể học miễn phí và chọn gói khi gần thi hơn.")}
        {result?.kind === "suggested" && <>
          <strong>{en ? result.plan.name_en : result.plan.name_vi} · {formatVnd(result.total)}</strong>
          <p>{en ? "Lowest total to reach your exam date. Estimated expiry " : "Tổng tiền thấp nhất trong các gói dùng đến ngày thi. Dự kiến hết hạn lúc "}
            {formatVnDateTime(result.end, en ? "en" : "vi")}{en ? " (Vietnam time)." : " (giờ Việt Nam)."}</p>
          {slug === result.plan.slug
            ? <span className="font-semibold">{en ? "Already selected" : "Bạn đang chọn gói này"}</span>
            : <button type="button" disabled={disabled} className="min-h-11 font-semibold underline underline-offset-4"
                onClick={() => onSelect(result.plan)}>{en ? "Select this plan" : "Chọn gói này"}</button>}
        </>}
      </div>
    </div>
  );
}
