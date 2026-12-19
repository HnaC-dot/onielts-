"use client";

import { rememberPayment, usePurchaseConfirmation } from "./use-purchase-confirmation";
import { PlanAdvisor } from "./plan-advisor";
import { onieLabel } from "@/lib/onie-copy";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  CheckCircle2,
  Crown,
  Loader2,
  QrCode,
  ShieldCheck,
  Tag,
} from "lucide-react";
import type { PricingPlan, PromoBanner, SessionUser } from "@/lib/types";
import { planGoal, initialPlan, pricingSignInHref, quotePlan, type AppliedPromo } from "@/lib/premium-offer";
import { trackEvent, trackViewPricing } from "@/lib/analytics";
import { hasAnalyticsConsent } from "@/lib/cookie-consent";
import { formatVnd } from "@/lib/utils";
import { BestValuePlanBadge } from "./best-value-plan-badge";
import { Card } from "./ui/card";
import { Button, buttonVariants } from "./ui/button";
import type { ActiveCheckout } from "./pricing-checkout-dialog";

const PricingCheckoutDialog = dynamic(
  () => import("./pricing-checkout-dialog").then((module) => module.PricingCheckoutDialog),
  {
    loading: () => (
      <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60">
        <Loader2 className="h-8 w-8 animate-spin text-white" role="status" aria-label="Đang tải thanh toán / Loading checkout" />
      </div>
    ),
  }
);

interface PricingClientProps {
  plans: PricingPlan[];
  requestedPlan?: string;
  banner: PromoBanner;
  user: Pick<SessionUser, "id" | "isPremium" | "premium_expires_at"> | null;
  serverNowMs: number;
  children: React.ReactNode;
}

function PricingPromoBanner({ banner, isEn, serverNowMs }: {
  banner: PromoBanner;
  isEn: boolean;
  serverNowMs: number;
}) {
  const targetMs = Date.parse(banner.ends_at);
  if (Number.isFinite(targetMs) && targetMs <= serverNowMs) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <p>{isEn ? banner.title_en : banner.title_vi}</p>
    </div>
  );
}

const PROMO_RESUME_KEY = "onielts_pricing_promo";

export function PricingClient({
  plans,
  requestedPlan,
  banner,
  user,
  serverNowMs,
  children,
}: PricingClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";
  const router = useRouter();

  const [slug, setSlug] = useState(() => initialPlan(plans, requestedPlan)?.slug);
  const selected = plans.find(p => p.slug === slug);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoErr, setPromoErr] = useState("");
  const [checking, setChecking] = useState(Boolean(user && requestedPlan));
  const checkingRef = useRef(false);
  const creationInFlight = useRef(false);
  const checkoutIntents = useRef(new Map<string, string>());
  const [creatingSlug, setCreatingSlug] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<ActiveCheckout | null>(null);
  const [checkoutErr, setCheckoutErr] = useState("");
  const [paid, setPaid] = useState(false);
  usePurchaseConfirmation(Boolean(user), checkout?.sandboxMocked ? undefined : checkout?.orderCode, code => {
    setPaid(true);
    setCheckout(current => current?.orderCode === code ? null : current);
    setCheckoutErr("");
    router.refresh();
  });

  const applyPromo = React.useCallback(async (code: string) => {
    if (!code || checkingRef.current || creationInFlight.current) return;
    checkingRef.current = true;
    setChecking(true);
    setPromoInput(code);
    setPromoErr("");
    setCheckoutErr("");
    setAppliedPromo(null);
    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.promo?.code || !Number.isFinite(data.promo.discount_percent)) {
        setPromoErr(data?.error || (isEn ? "Invalid code" : "Mã không hợp lệ"));
        return;
      }
      setAppliedPromo(data.promo);
    } catch {
      setPromoErr(isEn ? "Could not verify the code. Try again." : "Chưa kiểm tra được mã. Vui lòng thử lại.");
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, [isEn]);

  // Store only the applied code in this tab. Always ask the server for a fresh quote after login.
  const resuming = Boolean(user && requestedPlan);
  useEffect(() => {
    if (!resuming) return;
    const id = window.setTimeout(() => {
      let code = "";
      try {
        const raw = sessionStorage.getItem(PROMO_RESUME_KEY);
        sessionStorage.removeItem(PROMO_RESUME_KEY);
        const saved = raw && JSON.parse(raw);
        if (saved?.slug === requestedPlan && saved.expires > Date.now() &&
          typeof saved.code === "string" && saved.code.length <= 40) code = saved.code;
      } catch { /* Storage is optional. */ }
      if (code) void applyPromo(code);
      else setChecking(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [resuming, requestedPlan, applyPromo]);

  useEffect(() => {
    return trackViewPricing(plans.length);
  }, [plans.length]);

  const unapplied = Boolean(promoInput.trim()) && !appliedPromo;
  const handleStartCheckout = async (plan: PricingPlan) => {
    if (creationInFlight.current || checking || checkingRef.current || unapplied) return;
    setCheckoutErr("");
    if (!user) {
      try {
        if (appliedPromo) sessionStorage.setItem(PROMO_RESUME_KEY, JSON.stringify({
          slug: plan.slug, code: appliedPromo.code, expires: Date.now() + 30 * 60_000,
        }));
        else sessionStorage.removeItem(PROMO_RESUME_KEY);
      } catch { /* Continue sign-in even when storage is disabled. */ }
      trackEvent("premium_login_start", { plan_months: plan.duration_months });
      router.push(pricingSignInHref(plan.slug));
      return;
    }
    creationInFlight.current = true;
    setCreatingSlug(plan.slug);
    const storageKey = `onielts_checkout_intent:${user.id}:${plan.slug}:${appliedPromo?.code ?? ""}`;
    const rememberIntent = (id: string | null) => {
      if (id) checkoutIntents.current.set(storageKey, id);
      else checkoutIntents.current.delete(storageKey);
      try {
        if (id) sessionStorage.setItem(storageKey, id);
        else sessionStorage.removeItem(storageKey);
      } catch { /* Keep the intent in memory when browser storage is unavailable. */ }
    };
    try {
      const returnedFromCancel =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("cancelled") === "1";
      let intentId = returnedFromCancel ? undefined : checkoutIntents.current.get(storageKey);
      if (!returnedFromCancel) {
        try { intentId ??= sessionStorage.getItem(storageKey) ?? undefined; } catch { /* Storage unavailable. */ }
      }
      intentId ??= crypto.randomUUID();
      rememberIntent(intentId);
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planSlug: plan.slug,
          intentId,
          promoCode: appliedPromo?.code,
          provider: "payos",
          analyticsConsent: hasAnalyticsConsent(),
          ...(returnedFromCancel ? { forceRefresh: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 202) {
        if (data.intentId) rememberIntent(data.intentId);
        setCheckoutErr(data.message || "Đang đối soát đơn với PayOS.");
        return;
      }
      if (!res.ok) {
        if (data.resetIntent) rememberIntent(null);
        if (data.paid) router.refresh();
        setCheckoutErr(data?.error || "Không thể khởi tạo thanh toán.");
        return;
      }
      if (data.order.checkout_intent_id) rememberIntent(data.order.checkout_intent_id);
      if (!data.checkout.sandboxMocked && !data.checkout.checkoutUrl) {
        setCheckoutErr(isEn ? "Payment link unavailable. Please retry." : "Chưa nhận được liên kết thanh toán. Vui lòng thử lại.");
        return;
      }
      if (!data.checkout.sandboxMocked) {
        rememberPayment(data.order.order_code);
        trackEvent("begin_checkout", { plan_months: plan.duration_months, currency: "VND", value: data.order.amount_vnd });
      }
      setPaid(false);
      setCheckout({
        orderCode: data.order.order_code,
        planName: isEn ? plan.name_en : plan.name_vi,
        amountVnd: data.order.amount_vnd,
        expectedVnd: quotePlan(plan, appliedPromo).total,
        discountVnd: data.order.discount_vnd,
        promoCode: data.order.promo_code,
        checkoutUrl: data.checkout.checkoutUrl,
        qrCode: data.checkout.qrCode,
        sandboxMocked: data.checkout.sandboxMocked,
      });
    } catch {
      setCheckoutErr(
        isEn
          ? "Network error while creating checkout link. Please try again."
          : "Lỗi kết nối máy chủ khi tạo link thanh toán. Vui lòng thử lại."
      );
    } finally {
      creationInFlight.current = false;
      setCreatingSlug(null);
    }
  };

  const selectPlan = (plan: PricingPlan, source: "advisor" | "catalog") => {
    setSlug(plan.slug);
    setCheckoutErr("");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("plan", plan.slug);
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore history error
      }
    }
    trackEvent("premium_plan_select", { plan_months: plan.duration_months, source });
  };
  const options = plans.map(plan => ({ plan, ...quotePlan(plan, appliedPromo) }));
  const lowestMonthly = Math.min(...options.map(option => option.perMonth));
  const quote = options.find(option => option.plan.slug === slug);
  const busy = creatingSlug !== null || checking;
  const clearPromo = (value: string) => {
    setPromoInput(value);
    setAppliedPromo(null);
    setPromoErr("");
    setCheckoutErr("");
  };
  return (
    <div className="space-y-5 sm:space-y-7">
      {paid && <p role="status" className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
        {isEn ? "Payment confirmed. Thank you!" : "Đã xác nhận thanh toán. Cảm ơn bạn!"}
      </p>}
      {user?.isPremium && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-emerald-300 bg-emerald-50/50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
          <div className="flex items-center gap-3">
            <Crown className="size-5 shrink-0 text-amber-500" />
            <div className="text-sm">
              <strong>{isEn ? "Premium is active" : "Bạn đang dùng Premium"}</strong>
              {user.premium_expires_at && (
                <p className="text-xs">
                  {isEn ? "Valid through " : "Hạn dùng đến "}
                  {new Date(user.premium_expires_at).toLocaleDateString(isEn ? "en-GB" : "vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}.
                  {isEn ? " Extensions add to your current plan." : " Mua thêm sẽ cộng dồn thời hạn."}
                </p>
              )}
            </div>
          </div>
          <Link href="/writing" className={buttonVariants()}>{isEn ? "Practise Writing" : "Luyện Writing"}</Link>
        </Card>
      )}

      {plans.length === 0 ? (
        <Card className="space-y-3 p-5 text-center" role="status">
          <p>{isEn ? "Plans are temporarily unavailable. Please try again later." : "Chưa có bảng giá khả dụng. Bạn vui lòng thử lại sau."}</p>
          <Link className={buttonVariants()} href="/tests">{isEn ? "Practise for free" : "Làm đề miễn phí"}</Link>
        </Card>
      ) : (
        <div className="space-y-4">
          <PlanAdvisor plans={plans} promo={appliedPromo} now={serverNowMs} en={isEn}
            expiry={user?.isPremium ? user.premium_expires_at : null} disabled={busy}
            slug={slug ?? ""} onSelect={plan => selectPlan(plan, "advisor")} />
          <fieldset disabled={creatingSlug !== null} className="min-w-0">
            <legend className="sr-only">{isEn ? "Choose a plan" : "Chọn gói học"}</legend>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
              {options.map(({ plan, total, perMonth }) => {
                const chosen = plan.slug === slug;
                const best = perMonth === lowestMonthly && options.some(o => o.perMonth > perMonth);
                return (
                  <label key={plan.id} className={`relative flex min-w-0 cursor-pointer flex-col gap-1 rounded-2xl border-2 p-3 transition focus-within:ring-2 focus-within:ring-emerald-500 focus-within:ring-offset-2 sm:p-5 ${
                    chosen ? "border-emerald-700 bg-emerald-50 dark:border-emerald-400 dark:bg-emerald-950"
                      : "border-slate-200 bg-white hover:border-emerald-400 dark:border-slate-800 dark:bg-slate-900"
                  }`}>
                    <span className="flex items-center justify-between gap-1">
                      <span className="text-[13px] min-[360px]:text-sm font-bold sm:text-lg">{isEn ? plan.name_en : plan.name_vi}</span>
                      <input type="radio" name="premium-plan" value={plan.slug} checked={chosen}
                        className="size-4 shrink-0 accent-emerald-700"
                        onChange={() => selectPlan(plan, "catalog")} />
                    </span>
                    <span className="min-h-8 text-xs text-slate-600 dark:text-slate-300 sm:min-h-5">{planGoal(plan.duration_months, isEn)}</span>
                    <span className="text-xl font-bold tracking-tight tabular-nums sm:text-2xl">{formatVnd(total)}</span>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      ≈ {formatVnd(perMonth)}/{isEn ? "mo" : "tháng"}
                    </span>
                    <span className="mt-1 flex min-h-5 flex-wrap items-center gap-1.5">
                      {best ? <BestValuePlanBadge isEn={isEn} /> : plan.is_popular ?
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200">{isEn ? "Popular" : "Phổ biến"}</span>
                        : null}
                      {plan.original_price_vnd > total && (
                        <span className="text-xs text-slate-500 line-through dark:text-slate-400">
                          {formatVnd(plan.original_price_vnd)}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <Card className="space-y-3 p-3 sm:p-5">
            {banner.is_active && <PricingPromoBanner banner={banner} isEn={isEn} serverNowMs={serverNowMs} />}
            <form onSubmit={e => { e.preventDefault(); void applyPromo(promoInput.trim()); }} className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Tag aria-hidden className="absolute left-3 top-3.5 size-4 text-slate-500" />
                <input id="promo-code-input" type="text" value={promoInput} disabled={busy}
                  maxLength={40} autoComplete="off"
                  onChange={e => clearPromo(e.target.value.toUpperCase())}
                  aria-label={isEn ? "Promo code" : "Mã giảm giá"}
                  placeholder={isEn ? "Promo code" : "Mã giảm giá"}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-2 text-base placeholder:text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>
              {appliedPromo ? (
                <Button type="button" disabled={busy} variant="outline" className="min-h-11" onClick={() => clearPromo("")}>
                  {isEn ? "Remove" : "Bỏ mã"}
                </Button>
              ) : (
                <Button type="submit" id="apply-promo-btn" className="min-h-11" variant="outline" disabled={busy || !promoInput.trim()}>
                  {checking && <Loader2 className="size-4 animate-spin" />}
                  {isEn ? "Apply" : "Áp mã"}
                </Button>
              )}
            </form>
            {unapplied && !busy && (
              <p className="text-xs text-slate-600 dark:text-slate-300" role="status">
                {isEn ? "Apply the code or " : "Hãy áp mã hoặc "}
                <button type="button" className="font-semibold underline" onClick={() => clearPromo("")}>
                  {isEn ? "continue without a code" : "tiếp tục không dùng mã"}
                </button>
              </p>
            )}
            {promoErr && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{promoErr}</p>}
            {checkoutErr && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">{checkoutErr}</p>}
            {selected && quote ? (
              <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700">
                <div aria-live="polite">
                  <div className="flex flex-wrap items-center justify-between gap-x-4">
                    <span className="text-sm font-medium">{isEn ? selected.name_en : selected.name_vi}</span>
                    <strong className="text-xl tabular-nums">{formatVnd(quote.total)}</strong>
                  </div>
                  {appliedPromo && <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    {isEn ? "You save " : "Đã giảm "}{formatVnd(quote.saved)}
                  </p>}
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    {isEn ? "One VietQR payment · No auto-renewal · 24h refund" : "Trả một lần qua VietQR · Không tự gia hạn · Hoàn tiền 24h"}
                  </p>
                </div>
                <Button type="button" id={`buy-plan-${selected.slug}`} size="lg" disabled={busy || unapplied}
                  onClick={() => handleStartCheckout(selected)} className="w-full whitespace-normal px-3 text-sm sm:w-auto sm:px-6">
                  {creatingSlug ? <Loader2 className="size-4 animate-spin" /> : user ? <QrCode className="size-4" /> : <Crown className="size-4" />}
                  {!user ? (isEn ? "Sign in to continue" : "Đăng nhập để tiếp tục")
                    : user.isPremium ? (isEn ? "Extend via VietQR" : "Gia hạn qua VietQR")
                    : (isEn ? "Pay via VietQR" : "Thanh toán VietQR")}
                </Button>
              </div>
            ) : (
              <p role="status" className="text-sm">{isEn ? "This plan is no longer available. Please choose another." : "Gói đã chọn không còn bán. Vui lòng chọn gói khác."}</p>
            )}
          </Card>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">
            <a href="#compare" className="hover:underline">{isEn ? "Compare with Free" : "So sánh với Free"}</a>
            <Link href="/legal/refund-policy" className="hover:underline">{isEn ? "24h refund policy" : "Chính sách hoàn tiền 24h"}</Link>
          </div>
          {selected && (
            <details open className="rounded-xl border border-slate-200 px-4 dark:border-slate-800">
              <summary className="cursor-pointer py-3 text-sm font-semibold">{isEn ? "Plan details" : "Quyền lợi của gói đã chọn"}</summary>
              <ul className="space-y-2 pb-4 text-sm">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  {isEn ? "Get Writing and Speaking feedback from Onie AI with a daily allowance for each skill." : "Trợ lý AI Onie chấm Writing và Speaking theo hạn mức hằng ngày của từng kỹ năng."}
                </li>
                {(isEn ? selected.features_en : selected.features_vi).filter(text => !/không giới hạn|unlimited|\d+\s*%|riêng tư mặc định|private[- ]by[- ]default/i.test(text)).map(feat => (
                  <li key={onieLabel(feat)} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />{onieLabel(feat)}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {children}
      {checkout && (
        <PricingCheckoutDialog checkout={checkout} isEn={isEn} onClose={() => setCheckout(null)} onError={setCheckoutErr} />
      )}
    </div>
  );
}
