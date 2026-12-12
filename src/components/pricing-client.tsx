"use client";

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
import { BEST_VALUE_PLAN_SLUG } from "@/lib/pricing-plans";
import { formatVnd } from "@/lib/utils";
import { BestValuePlanBadge } from "./best-value-plan-badge";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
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
  banner: PromoBanner;
  user: Pick<SessionUser, "id" | "isPremium" | "premium_expires_at"> | null;
  serverNowMs: number;
  children: React.ReactNode;
}

function getCountdownParts(targetIso: string, nowMs: number) {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) {
    return { days: 0, hours: 0, mins: 0, secs: 0, expired: true };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, mins: 0, secs: 0, expired: true };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return { days, hours, mins, secs, expired: false };
}

function PricingCountdownBanner({ banner, isEn, serverNowMs }: {
  banner: PromoBanner;
  isEn: boolean;
  serverNowMs: number;
}) {
  const [countdown, setCountdown] = useState(() => getCountdownParts(banner.ends_at, serverNowMs));

  useEffect(() => {
    const sync = () => setCountdown(getCountdownParts(banner.ends_at, Date.now()));
    const raf = requestAnimationFrame(sync);
    const id = setInterval(sync, 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [banner.ends_at]);

  if (countdown.expired) return null;
  return (
    <div className="rounded-3xl bg-emerald-900 p-5 text-white shadow-sm sm:px-8 sm:py-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <span className="inline-block rounded-full bg-amber-300/20 px-3 py-0.5 text-[11px] font-bold text-amber-200">
            {isEn ? banner.badge_en : banner.badge_vi}
          </span>
          <p className="text-base font-bold sm:text-lg">
            {isEn ? banner.title_en : banner.title_vi}
          </p>
        </div>
        <div className="flex items-center gap-2 text-center">
          {[
            { val: countdown.days, lbl: isEn ? "Days" : "Ngày" },
            { val: countdown.hours, lbl: isEn ? "Hrs" : "Giờ" },
            { val: countdown.mins, lbl: isEn ? "Min" : "Phút" },
            { val: countdown.secs, lbl: isEn ? "Sec" : "Giây" },
          ].map((u) => (
            <div key={u.lbl} className="min-w-[54px] rounded-xl bg-white/10 px-2.5 py-2">
              <p className="font-mono text-lg font-bold leading-none">
                {String(u.val).padStart(2, "0")}
              </p>
              <p className="mt-1 text-[10px] text-emerald-100">{u.lbl}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PricingClient({
  plans,
  banner,
  user,
  serverNowMs,
  children,
}: PricingClientProps) {
  const locale = useLocale();
  const isEn = locale === "en";
  const router = useRouter();

  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discount_percent: number;
    max_discount_vnd: number | null;
  } | null>(null);
  const [promoMsg, setPromoMsg] = useState("");
  const [promoErr, setPromoErr] = useState("");

  const creationInFlight = useRef(false);
  const checkoutIntents = useRef(new Map<string, string>());
  const [creatingSlug, setCreatingSlug] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<ActiveCheckout | null>(null);
  const [checkoutErr, setCheckoutErr] = useState("");

  const computeFinalPrice = (priceVnd: number) => {
    if (!appliedPromo) return priceVnd;
    const raw = Math.round((priceVnd * appliedPromo.discount_percent) / 100);
    const discount = appliedPromo.max_discount_vnd
      ? Math.min(raw, appliedPromo.max_discount_vnd)
      : raw;
    return Math.max(1000, priceVnd - discount);
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoErr("");
    setPromoMsg("");
    if (!promoInput.trim()) return;
    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAppliedPromo(null);
        setPromoErr(data?.error || "Mã không hợp lệ");
        return;
      }
      setAppliedPromo(data.promo);
      setPromoMsg(
        isEn
          ? `Code ${data.promo.code} applied (-${data.promo.discount_percent}%)!`
          : `Đã áp dụng mã ${data.promo.code} — giảm thêm ${data.promo.discount_percent}%!`
      );
    } catch {
      setAppliedPromo(null);
      setPromoErr(
        isEn
          ? "Network error while checking promo code."
          : "Lỗi kết nối máy chủ khi kiểm tra mã giảm giá."
      );
    }
  };

  const handleStartCheckout = async (plan: PricingPlan) => {
    if (creationInFlight.current) return;
    setCheckoutErr("");
    if (!user) {
      router.push("/auth");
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
      let intentId = checkoutIntents.current.get(storageKey);
      try { intentId ??= sessionStorage.getItem(storageKey) ?? undefined; } catch { /* Storage unavailable. */ }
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
      setCheckout({
        orderCode: data.order.order_code,
        planName: isEn ? plan.name_en : plan.name_vi,
        amountVnd: data.order.amount_vnd,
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

  return (
    <div className="space-y-10">
      {banner.is_active && <PricingCountdownBanner banner={banner} isEn={isEn} serverNowMs={serverNowMs} />}

      {/* Active Premium Status Banner */}
      {user?.isPremium && (
        <Card className="border-emerald-300 bg-emerald-50/50 p-5 dark:border-emerald-800 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Crown className="h-6 w-6 text-amber-500" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {isEn ? "Your account has active Premium access!" : "Tài khoản của bạn đang sử dụng gói Premium!"}
                </p>
                {user.premium_expires_at && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {isEn ? "Valid until: " : "Hạn sử dụng đến: "}
                    <strong>
                      {new Date(user.premium_expires_at).toLocaleDateString("vi-VN")}
                    </strong>
                    {" — "}
                    {isEn ? "New purchases stack automatically." : "Mua thêm sẽ tự động cộng dồn thời hạn."}
                  </p>
                )}
              </div>
            </div>
            <Link href="/writing">
              <Button size="sm">{isEn ? "Use Unlimited AI" : "Dùng AI không giới hạn"}</Button>
            </Link>
          </div>
        </Card>
      )}

      {/* Promo Code Input */}
      <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            {isEn
              ? "One-time VND payment via VietQR (PayOS) · No automatic renewal"
              : "Thanh toán 1 lần qua VietQR (PayOS) · Không tự động gia hạn"}
          </span>
          <Link href="/legal/refund-policy" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            {isEn ? "Payment policy" : "Chính sách thanh toán"}
          </Link>
        </div>

        <form onSubmit={handleApplyPromo} className="flex items-center gap-2">
          <div className="relative">
            <Tag className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              id="promo-code-input"
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              placeholder="ONIELTS15"
              className="w-40 rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-bold uppercase dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <Button type="submit" id="apply-promo-btn" variant="outline" size="sm">
            {isEn ? "Apply Code" : "Áp mã"}
          </Button>
        </form>
      </div>

      {promoMsg && (
        <p className="text-right text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          ✓ {promoMsg}
        </p>
      )}
      {promoErr && <p className="text-right text-xs font-semibold text-red-600">{promoErr}</p>}
      {checkoutErr && (
        <p className="rounded-xl bg-red-50 p-3 text-xs font-medium text-red-700">{checkoutErr}</p>
      )}

      {/* 4 Plan Cards (1 / 3 / 6 / 12 months) */}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const finalPrice = computeFinalPrice(plan.price_vnd);
          const perMonth = Math.round(finalPrice / plan.duration_months);
          const savePct = plan.original_price_vnd > plan.price_vnd
            ? Math.round(((plan.original_price_vnd - finalPrice) / plan.original_price_vnd) * 100)
            : 0;
          const features = isEn ? plan.features_en : plan.features_vi;
          const isBestValue = plan.slug === BEST_VALUE_PLAN_SLUG;

          return (
            <Card
              key={plan.id}
              className={`relative flex flex-col justify-between p-6 transition ${
                isBestValue
                  ? "border-2 border-red-500 shadow-lg shadow-red-950/5 dark:border-red-500"
                  : plan.is_popular
                    ? "border-2 border-emerald-600 shadow-lg"
                    : "hover:border-emerald-300 hover:shadow-md"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {isEn ? plan.name_en : plan.name_vi}
                  </h2>
                  {isBestValue ? (
                    <BestValuePlanBadge isEn={isEn} />
                  ) : plan.is_popular && (
                    <Badge className="bg-emerald-600 text-white border-emerald-600">
                      {isEn ? "Most Popular" : "Phổ biến nhất"}
                    </Badge>
                  )}
                </div>

                <div className="mt-4">
                  {savePct > 0 && (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="line-through">{formatVnd(plan.original_price_vnd)}</span>
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                        -{savePct}%
                      </span>
                    </div>
                  )}
                  <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {formatVnd(finalPrice)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    ≈ {formatVnd(perMonth)} / {isEn ? "month · One-time" : "tháng · Trả 1 lần"}
                  </p>
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                  {features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                type="button"
                id={`buy-plan-${plan.slug}`}
                size="lg"
                variant={isBestValue || plan.is_popular ? "default" : "outline"}
                disabled={creatingSlug !== null}
                onClick={() => handleStartCheckout(plan)}
                className="mt-6 w-full"
              >
                {creatingSlug === plan.slug ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <QrCode className="h-4 w-4" />
                )}
                {isEn ? "Pay via VietQR" : "Thanh toán VietQR"}
              </Button>
            </Card>
          );
        })}
      </div>

      {children}

      {checkout && (
        <PricingCheckoutDialog checkout={checkout} isEn={isEn} onClose={() => setCheckout(null)} onError={setCheckoutErr} />
      )}
    </div>
  );
}
