"use client";

import Link from "next/link";
import { useLocale } from "next-intl";
import { trackEvent } from "@/lib/analytics";
import type { UsageCheckResult } from "@/lib/usage-limits";

export type StudySkill = "writing" | "speaking";
export type StudyFeature = StudySkill | "conversation" | "generator";

export function recordExhaustion(skill: StudyFeature, usage?: UsageCheckResult | null) {
  if (!usage || usage.isPremium || usage.remaining !== 0 || !usage.resetsAt) return;
  try {
    const key = "onie:exhausted:" + skill;
    if (sessionStorage.getItem(key) === usage.resetsAt) return;
    sessionStorage.setItem(key, usage.resetsAt);
  } catch { /* Storage may be blocked. */ }
  trackEvent("free_quota_exhausted", { skill, period: usage.period });
}

export function recordEvaluation(skill: StudySkill, usage?: UsageCheckResult | null, mocked?: boolean) {
  if (!usage || mocked) return;
  if (usage.firstEvaluation) trackEvent("first_evaluation", { skill });
  recordExhaustion(skill, usage);
}

export function ResetTime({ at }: { at?: string }) {
  const en = useLocale() === "en";
  if (!at || !Number.isFinite(Date.parse(at))) return null;
  const when = new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
    day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date(at));
  return <p>{en ? "Free checks reset on " : "Lượt miễn phí được cấp lại vào "}
    <time dateTime={at}>{when}</time>{en ? " (Vietnam time)." : " (giờ Việt Nam)."}</p>;
}

export function StudyUpgrade({ skill, usage }: { skill: StudySkill; usage?: UsageCheckResult | null }) {
  const en = useLocale() === "en";
  if (!usage || usage.isPremium || !usage.limit || usage.remaining === null || usage.period !== "monthly") return null;
  const name = skill === "writing" ? "Writing" : "Speaking";
  const count = usage.remaining + "/" + usage.limit;
  return (
    <aside className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
      <div>
        <p className="font-semibold">{en ? count + " free " + name + " checks left this month"
          : "Bạn còn " + count + " lượt chấm " + name + " miễn phí tháng này"}</p>
        {usage.remaining === 0 && <ResetTime at={usage.resetsAt} />}
        {usage.premiumDaily && <p>{en ? "Premium includes up to " + usage.premiumDaily + " " + name + " checks a day with Onie."
          : "Với Premium, Onie chấm tối đa " + usage.premiumDaily + " bài " + name + " mỗi ngày."}</p>}
      </div>
      <Link href="/pricing" prefetch={false} target="_blank" rel="noopener"
        className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        onClick={() => trackEvent("study_upgrade_click", { skill, placement: "result" })}>
        {en ? "Explore Premium ↗" : "Khám phá Premium ↗"}
      </Link>
    </aside>
  );
}
