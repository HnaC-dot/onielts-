"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { X } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import type { UsageCheckResult } from "@/lib/usage-limits";
import { formatVnd } from "@/lib/utils";
import { recordExhaustion, ResetTime, type StudyFeature } from "./study-upgrade";

interface PaywallModalProps {
  open: boolean;
  onClose: () => void;
  skill: StudyFeature;
  usage?: UsageCheckResult | null;
  reason?: "quota" | "premium_feature";
}

export function PaywallModal({ open, onClose, skill, usage, reason = "quota" }: PaywallModalProps) {
  const en = useLocale() === "en";
  const dialog = useRef<HTMLDialogElement>(null);
  const quota = reason === "quota";
  const offer = quota ? usage?.offer : undefined;
  const name = {
    writing: "Writing", speaking: "Speaking",
    conversation: en ? "Conversation" : "Hội thoại",
    generator: en ? "Sample answers" : "Bài mẫu",
  }[skill];
  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    el.showModal();
    if (quota) recordExhaustion(skill, usage);
    return () => el.close();
  }, [open, quota, skill, usage]);

  if (!open) return null;
  return (
    <dialog ref={dialog} id="paywall-modal" aria-labelledby="paywall-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === dialog.current) onClose(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md space-y-4 overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-white">
      <div className="flex items-start justify-between gap-2">
        <h2 id="paywall-title" className="pt-2 text-xl font-bold">
          {quota ? (en ? "No free checks left · " : "Bạn đã hết lượt miễn phí · ") + name
            : (en ? "Improve your " + name + " with Premium" : "Nâng cấp bài " + name + " với Premium")}
        </h2>
        <button type="button" className="grid size-11 shrink-0 place-items-center" onClick={onClose} aria-label={en ? "Close" : "Đóng"}><X /></button>
      </div>
      {quota && usage?.limit && <div className="space-y-1 text-sm leading-6">
        {usage.period === "monthly" && (
          <p>{en ? "Used " : "Đã dùng "}{usage.used}/{usage.limit}{en ? " this month." : " lượt tháng này."}</p>
        )}
        <ResetTime at={usage.resetsAt} />
      </div>}
      <div className="space-y-2 rounded-xl bg-emerald-50 p-4 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100">
        <p>{quota
          ? (en ? "Premium gives you more Onie credits, refreshed every day."
            : "Nâng cấp Premium để có thêm lượt dùng Onie. Lượt được cấp lại mỗi ngày.")
          : (en ? "Get suggestions from Onie for more natural phrasing with Premium."
            : "Với Premium, Onie gợi ý cách diễn đạt tự nhiên hơn cho bài của bạn.")}</p>
        {offer && <p className="font-bold">{formatVnd(offer.price)} / {offer.months}
          {en ? (offer.months === 1 ? " month" : " months") : " tháng"}</p>}
      </div>
      <Link href={offer ? "/pricing?plan=" + encodeURIComponent(offer.slug) : "/pricing"}
        target="_blank" rel="noopener" prefetch={false}
        className="flex min-h-11 items-center justify-center rounded-xl bg-emerald-700 font-bold text-white hover:bg-emerald-800"
        onClick={() => trackEvent("study_upgrade_click", { skill, placement: reason })}>
        {en ? "Explore Premium ↗" : "Xem gói Premium ↗"}
      </Link>
      <button
        type="button"
        onClick={onClose}
        className="min-h-11 w-full rounded-xl border border-slate-200 font-semibold transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
      >
        {en ? "Keep learning for free" : "Tiếp tục học miễn phí"}
      </button>
    </dialog>
  );
}
