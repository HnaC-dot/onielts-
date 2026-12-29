"use client";

import React, { useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Check, Copy, Gift, Users } from "lucide-react";
import type { UserReferralItem } from "@/lib/types";
import { copyTextToClipboard } from "@/lib/clipboard";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";

export function ReferralClient({
  referralCode,
  referrals,
  siteBaseUrl = "https://onielts.vn",
}: {
  referralCode: string;
  referrals: UserReferralItem[];
  siteBaseUrl?: string;
}) {
  const locale = useLocale();
  const isEn = locale === "en";
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const shareUrl = `${siteBaseUrl.replace(/\/+$/, "")}/auth?ref=${referralCode}`;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      setCopyFeedback({
        tone: "success",
        text: isEn
          ? "Referral link copied to clipboard."
          : "Đã sao chép liên kết giới thiệu vào bộ nhớ tạm.",
      });
      setTimeout(() => setCopied(false), 1800);
      return;
    }

    setCopied(false);
    inputRef.current?.focus();
    inputRef.current?.select();
    setCopyFeedback({
      tone: "error",
      text: isEn
        ? "Browser blocked clipboard access — the link is selected above, press Ctrl+C / Cmd+C to copy."
        : "Trình duyệt chặn tự sao chép — liên kết đã được bôi đen, hãy nhấn Ctrl+C / Cmd+C để sao chép.",
    });
  };

  const convertedCount = referrals.filter((r) => r.status === "converted_premium").length;

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-7 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Gift className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {isEn ? "Your Personal Referral Link" : "Liên kết giới thiệu của riêng bạn"}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEn
                ? "Automatic Premium bonus days are credited to your account when an invited friend upgrades to Premium (up to 90 bonus days/year; no cash payout)."
                : "Hệ thống tự động cộng thêm ngày Premium vào tài khoản của bạn khi bạn bè nâng cấp gói trả phí qua liên kết này (tối đa 90 ngày thưởng/năm; không quy đổi tiền mặt)."}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            ref={inputRef}
            type="text"
            readOnly
            value={shareUrl}
            onClick={(e) => e.currentTarget.select()}
            aria-label={isEn ? "Personal referral link" : "Liên kết giới thiệu cá nhân"}
            className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 font-mono text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          />
          <Button type="button" onClick={() => void handleCopy()} className="min-h-11">
            {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? (isEn ? "Copied!" : "Đã sao chép!") : isEn ? "Copy Link" : "Sao chép link"}
          </Button>
        </div>
        {copyFeedback && (
          <p
            role={copyFeedback.tone === "error" ? "alert" : "status"}
            className={`text-xs font-medium ${
              copyFeedback.tone === "error"
                ? "text-amber-800 dark:text-amber-300"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {copyFeedback.text}
          </p>
        )}
      </Card>

      <Card className="grid divide-y divide-slate-100 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs text-slate-500">{isEn ? "Your Code" : "Mã giới thiệu"}</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {referralCode}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">{isEn ? "Friends Signed Up" : "Bạn bè đã đăng ký"}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">{referrals.length}</p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">{isEn ? "Upgraded to Premium" : "Đã nâng cấp Premium"}</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {convertedCount}
          </p>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
          <Users className="h-4 w-4 text-emerald-600" />
          {isEn ? "Tracked Referrals" : "Danh sách lượt giới thiệu đã ghi nhận"}
        </h3>
        {referrals.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            {isEn ? "Share your link above to invite study buddies!" : "Chia sẻ đường dẫn phía trên cho bạn bè cùng ôn IELTS nhé!"}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {referrals.map((r, index) => (
              <div key={r.id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {isEn
                      ? `Invited learner #${referrals.length - index}`
                      : `Bạn học được mời #${referrals.length - index}`}
                  </p>
                  <p className="text-slate-500">
                    {new Date(r.created_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </p>
                </div>
                <Badge variant={r.status === "converted_premium" ? "default" : "secondary"}>
                  {r.status === "converted_premium"
                    ? isEn
                      ? "Qualified referral"
                      : "Đủ điều kiện thưởng"
                    : isEn
                      ? "Signed up"
                      : "Đã đăng ký"}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
