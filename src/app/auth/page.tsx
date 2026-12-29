"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Crown, Loader2, Mail, Shield, User } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { invalidateCompletedTestsCache } from "@/components/exam/completed-test-badge";
import { TurnstileWidget } from "@/components/turnstile-widget";
import {
  createSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from "@/lib/supabase/client";
import { isExamRoomPath } from "@/lib/exam-auth-shared";
import {
  resolveSignedInAuthRedirect,
  sanitizeCallbackNextPath,
} from "@/lib/domain-redirect";
import { drainVerifiedAuthAnalytics, trackEvent } from "@/lib/analytics";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: "popup" | "redirect";
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      width?: number;
      locale?: string;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

function getReadableAuthError(code: string, isEn: boolean): string {
  switch (code) {
    case "access_denied":
      return isEn
        ? "Google sign-in was cancelled or denied. You can try again below."
        : "Bạn đã hủy hoặc từ chối đăng nhập Google. Vui lòng thử lại bên dưới.";
    case "provider_error":
      return isEn
        ? "The sign-in provider returned an error. Please try again or use Email OTP."
        : "Nhà cung cấp đăng nhập trả về lỗi. Vui lòng thử lại hoặc dùng Email OTP.";
    case "exchange_failed":
      return isEn
        ? "Could not finish creating your session after Google sign-in. Please try signing in again."
        : "Không thể hoàn tất phiên đăng nhập sau khi xác thực Google. Vui lòng thử đăng nhập lại.";
    case "otp_failed":
      return isEn
        ? "The email sign-in link or code is invalid or expired. Please request a new one."
        : "Liên kết hoặc mã đăng nhập qua Email đã hết hạn hoặc không hợp lệ. Vui lòng gửi lại.";
    case "missing_code":
      return isEn
        ? "The sign-in callback was missing a verification code. Please start sign-in again."
        : "Đường dẫn xác thực thiếu mã đăng nhập. Vui lòng bắt đầu đăng nhập lại từ trang này.";
    case "supabase_unconfigured":
      return isEn
        ? "Authentication service is not configured on the server yet."
        : "Dịch vụ xác thực (Supabase Auth) chưa được cấu hình trên máy chủ.";
    default:
      return isEn
        ? "Sign-in did not complete. Please try again or use Email OTP."
        : "Đăng nhập Google chưa hoàn tất. Vui lòng thử lại hoặc dùng Email OTP.";
  }
}

function sanitizeNextPath(raw: string | null): string {
  return sanitizeCallbackNextPath(raw);
}

function getNextPath(): string {
  if (typeof window === "undefined") return "/";
  const params = new URLSearchParams(window.location.search);
  return sanitizeNextPath(params.get("next"));
}

function parsePricingPlanFromNext(rawNext: string | null): string | null {
  const safe = sanitizeCallbackNextPath(rawNext);
  if (!safe.startsWith("/pricing")) return null;
  const queryIdx = safe.indexOf("?");
  if (queryIdx < 0) return "premium";
  const sp = new URLSearchParams(safe.slice(queryIdx + 1));
  const plan = sp.get("plan")?.trim() || "";
  return plan || "premium";
}

function formatPlanLabel(slug: string, isEn: boolean): string {
  const map: Record<string, { vi: string; en: string }> = {
    "premium-1m": { vi: "Premium 1 tháng", en: "1-Month Premium" },
    "premium-3m": { vi: "Premium 3 tháng", en: "3-Month Premium" },
    "premium-6m": { vi: "Premium 6 tháng", en: "6-Month Premium" },
    "premium-12m": { vi: "Premium 12 tháng", en: "12-Month Premium" },
  };
  const found = map[slug.toLowerCase()];
  if (found) return isEn ? found.en : found.vi;
  return isEn ? "OnIELTS Premium Plan" : "Gói Ôn IELTS Premium";
}

export default function AuthPage() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const isEn = locale === "en";
  const supabaseReady = isSupabaseClientConfigured();
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const useGoogleIdToken = supabaseReady && Boolean(googleClientId);

  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [gisUnavailable, setGisUnavailable] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [fromExamRoom, setFromExamRoom] = useState(false);
  const [selectedPricingPlan, setSelectedPricingPlan] = useState<string | null>(null);
  const [referralCodeBanner, setReferralCodeBanner] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const examRedirect = isExamRoomPath(params.get("next"));
    const pricingPlanSlug = parsePricingPlanFromNext(params.get("next"));
    const ref = params.get("ref");
    const normalizedRef =
      ref && /^[a-z0-9_-]{3,32}$/i.test(ref) ? ref.toUpperCase() : null;
    if (normalizedRef) {
      document.cookie = `onielts_ref=${encodeURIComponent(normalizedRef)}; path=/; max-age=2592000; samesite=lax`;
    }
    const authError = params.get("error");

    fetch("/api/auth/session")
      .then((r) => (r.ok ? r.json().catch(() => null) : null))
      .then((d) => {
        if (!active) return;
        if (d?.user && !authError) {
          setRedirecting(true);
          invalidateCompletedTestsCache();
          window.location.assign(resolveSignedInAuthRedirect(params.get("next")));
          return;
        }
        setFromExamRoom(examRedirect);
        setSelectedPricingPlan(pricingPlanSlug);
        setReferralCodeBanner(normalizedRef);
        if (authError) {
          setErrorMsg(getReadableAuthError(authError, isEn));
        }
        if (d && typeof d.demoEnabled === "boolean") {
          setDemoEnabled(d.demoEnabled);
        }
      })
      .catch(() => {
        if (!active) return;
        setFromExamRoom(examRedirect);
        setSelectedPricingPlan(pricingPlanSlug);
        setReferralCodeBanner(normalizedRef);
        if (authError) {
          setErrorMsg(getReadableAuthError(authError, isEn));
        }
      });

    return () => {
      active = false;
    };
  }, [isEn]);

  const buildCallbackUrl = () => {
    const nextPath = getNextPath();
    return nextPath === "/"
      ? `${window.location.origin}/auth/callback?next=/`
      : `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
  };

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (!response.credential) {
        setErrorMsg(
          isEn
            ? "Did not receive a valid Google credential. Please try again."
            : "Không nhận được mã xác thực từ Google. Vui lòng thử lại."
        );
        return;
      }

      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setErrorMsg(getReadableAuthError("supabase_unconfigured", isEn));
        return;
      }

      setLoading(true);
      setErrorMsg("");
      if (process.env.NEXT_PUBLIC_AUTH_ANALYTICS_ENABLED !== "off") {
        trackEvent("login_start", { method: "google" });
      }
      try {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: response.credential,
        });

        if (error) {
          setErrorMsg(
            error.message ||
              (isEn
                ? "Could not sign in with Google. Please try again."
                : "Không thể đăng nhập bằng Google. Vui lòng thử lại.")
          );
          return;
        }

        // Ensure profile/referral attribution and claim signup analytics identically to /auth/callback
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete_id_token" }),
        }).catch(() => null);
        drainVerifiedAuthAnalytics();

        invalidateCompletedTestsCache();
        window.location.assign(getNextPath());
      } catch {
        setErrorMsg(isEn ? "Server connection error." : "Lỗi kết nối máy chủ.");
      } finally {
        setLoading(false);
      }
    },
    [isEn]
  );

  const initGoogleButton = useCallback(() => {
    if (!useGoogleIdToken || !googleClientId) return;
    const googleId = window.google?.accounts?.id;
    const container = googleBtnRef.current;
    if (!googleId || !container) return;

    googleId.initialize({
      client_id: googleClientId,
      callback: handleGoogleCredential,
      ux_mode: "popup",
    });

    container.innerHTML = "";
    const containerWidth = container.offsetWidth || 320;
    const width = Math.min(Math.max(containerWidth, 240), 384);

    googleId.renderButton(container, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      width,
      locale: isEn ? "en" : "vi",
    });
    setGisReady(true);
  }, [useGoogleIdToken, googleClientId, handleGoogleCredential, isEn]);

  useEffect(() => {
    initGoogleButton();
  }, [initGoogleButton]);

  useEffect(() => {
    if (!useGoogleIdToken || gisReady || gisUnavailable) return;
    const timer = window.setTimeout(() => {
      if (!window.google?.accounts?.id) {
        setGisUnavailable(true);
      }
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [useGoogleIdToken, gisReady, gisUnavailable]);

  const handleGoogleLogin = async () => {
    setErrorMsg("");
    if (supabaseReady) {
      const supabase = createSupabaseBrowserClient();
      if (supabase) {
        const redirectTo = buildCallbackUrl();
        if (process.env.NEXT_PUBLIC_AUTH_ANALYTICS_ENABLED !== "off") trackEvent("login_start", { method: "google" });
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (error) {
          setErrorMsg(
            error.message ||
              (isEn
                ? "Could not connect to Google Sign-In."
                : "Không thể kết nối Google Sign-In.")
          );
        }
        return;
      }
    }
    if (demoEnabled) {
      await handleDemoSwitch("demo-free-001");
      return;
    }
    setErrorMsg(
      isEn
        ? "Google Sign-In is not enabled on this server."
        : "Đăng nhập Google chưa được kích hoạt trên hệ thống."
    );
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) return;
    setLoading(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      if (supabaseReady) {
        const supabase = createSupabaseBrowserClient();
        if (supabase) {
          const { error } = await supabase.auth.signInWithOtp({
            email,
            options: {
              shouldCreateUser: true,
              emailRedirectTo: buildCallbackUrl(),
              ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
            },
          });
          if (error) {
            setErrorMsg(
              error.message ||
                (isEn
                  ? "Could not send sign-in email."
                  : "Không thể gửi email đăng nhập.")
            );
            setTurnstileReset((n) => n + 1);
            return;
          }
          // MASTER-096: Fire login_start only AFTER OTP dispatch succeeds
          if (process.env.NEXT_PUBLIC_AUTH_ANALYTICS_ENABLED !== "off") {
            trackEvent("login_start", { method: "email_otp" });
          }
          setOtpSent(true);
          setTurnstileReset((n) => n + 1);
          setStatusMsg(
            isEn
              ? "Sign-in email sent! Open your inbox and click the sign-in link (or enter the 6-digit OTP code if shown)."
              : "Đã gửi email đăng nhập! Hãy mở Gmail và bấm nút 'Sign in' trong thư (hoặc nhập mã 6 số nếu có)."
          );
          return;
        }
      }

      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_otp",
          email,
          honeypot,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || (isEn ? "Could not send OTP code." : "Không thể gửi mã OTP"));
        setTurnstileReset((n) => n + 1);
        return;
      }
      setOtpSent(true);
      setTurnstileReset((n) => n + 1);
      setStatusMsg(data.message || (isEn ? "Sign-in email sent." : "Đã gửi email đăng nhập."));
    } catch {
      setErrorMsg(isEn ? "Server connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_otp", email, code: otpCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || (isEn ? "Invalid OTP code." : "Mã OTP không hợp lệ"));
        return;
      }
      drainVerifiedAuthAnalytics();
      invalidateCompletedTestsCache();
      window.location.assign(getNextPath());
    } catch {
      setErrorMsg(isEn ? "Server connection error." : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSwitch = async (userId: string) => {
    if (!demoEnabled) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demo_switch", userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || (isEn ? "Demo mode is unavailable." : "Chế độ dùng thử không khả dụng."));
        return;
      }
      invalidateCompletedTestsCache();
      window.location.assign(getNextPath());
    } finally {
      setLoading(false);
    }
  };

  if (redirecting) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>
        <Card className="p-8 text-center space-y-3">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-600" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {isEn ? "You are already signed in" : "Bạn đã đăng nhập"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn ? "Redirecting you back..." : "Đang chuyển bạn về trang tiếp theo..."}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:py-16">
      {useGoogleIdToken && !gisUnavailable && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={initGoogleButton}
          onError={() => setGisUnavailable(true)}
        />
      )}
      <div className="mb-6 flex justify-center">
        <BrandLogo />
      </div>
      <Card className="p-5 sm:p-8 border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-center text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t("title")}
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {t("subtitle")}
        </p>

        {selectedPricingPlan && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <Crown className="h-3.5 w-3.5 text-amber-600" />
                {isEn
                  ? `Selected plan: ${formatPlanLabel(selectedPricingPlan, true)}`
                  : `Gói bạn đang chọn: ${formatPlanLabel(selectedPricingPlan, false)}`}
              </span>
              <Link
                href={
                  selectedPricingPlan === "premium"
                    ? "/pricing"
                    : `/pricing?plan=${encodeURIComponent(selectedPricingPlan)}`
                }
                className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {isEn ? "← Back to pricing" : "← Quay lại bảng giá"}
              </Link>
            </div>
            <p className="mt-1 text-[11px] opacity-90">
              {isEn
                ? "Sign in to continue directly to VietQR checkout for your selected plan."
                : "Đăng nhập để quay lại thẳng bước thanh toán VietQR cho gói bạn đã chọn."}
            </p>
          </div>
        )}

        {fromExamRoom && (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-center text-xs font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            {isEn
              ? "Please sign in to enter the exam room and automatically save your progress & scores."
              : "Vui lòng đăng nhập để vào phòng thi và tự động lưu tiến độ, điểm số của bạn."}
          </p>
        )}

        {referralCodeBanner && (
          <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-center text-xs font-medium text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
            {isEn
              ? `Signing up with referral code ${referralCodeBanner}. Your email and personal details are never shared with the referrer.`
              : `Bạn đang đăng ký qua mã giới thiệu ${referralCodeBanner}. Email và thông tin cá nhân của bạn tuyệt đối không bị chia sẻ cho người giới thiệu.`}
          </p>
        )}

        {useGoogleIdToken && !gisUnavailable ? (
          <div className="mt-6 flex min-h-[44px] w-full items-center justify-center">
            <div ref={googleBtnRef} className="flex w-full justify-center" />
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="mt-6 w-full"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            {t("googleButton")}
          </Button>
        )}

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span className="text-xs font-medium text-slate-500">{t("orEmail")}</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        {!otpSent ? (
          <form onSubmit={handleSendOtp} className="space-y-3">
            <input
              type="text"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t("emailLabel")}
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" aria-hidden="true" />
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("emailPlaceholder")}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-base sm:text-sm text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
            <TurnstileWidget
              onToken={setTurnstileToken}
              resetSignal={turnstileReset}
            />
            <Button type="submit" size="lg" disabled={loading} className="min-h-12 w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("sendOtp")}
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            {statusMsg && (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                {statusMsg}
              </p>
            )}
            <div>
              <label
                htmlFor="auth-otp"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t("otpLabel")}
              </label>
              <input
                id="auth-otp"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-lg font-bold tracking-widest text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <Button type="submit" size="lg" disabled={loading} className="min-h-12 w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("verifyOtp")}
            </Button>
          </form>
        )}

        {errorMsg && (
          <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">
            {errorMsg}
          </p>
        )}

        {demoEnabled && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              {t("demoTitle")}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t("demoSubtitle")}
            </p>
            <div className="mt-3 grid gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                id="demo-login-free"
                onClick={() => handleDemoSwitch("demo-free-001")}
                className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left"
              >
                <User className="h-4 w-4 shrink-0 text-slate-500" />
                <span className="min-w-0 break-words">{t("demoFree")} (minh.anh@onielts.vn)</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                id="demo-login-premium"
                onClick={() => handleDemoSwitch("demo-premium-002")}
                className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left"
              >
                <Crown className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="min-w-0 break-words">{t("demoPremium")} (hoang.nam@onielts.vn)</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                id="demo-login-admin"
                onClick={() => handleDemoSwitch("demo-admin-003")}
                className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left"
              >
                <Shield className="h-4 w-4 shrink-0 text-emerald-600" />
                <span className="min-w-0 break-words">{t("demoAdmin")} (admin@onielts.vn)</span>
              </Button>
            </div>
          </div>
        )}
        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {isEn ? (
            <>
              By signing in, you agree to Ôn IELTS&apos;s{" "}
              <Link href="/legal/terms" className="font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/legal/privacy" className="font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400">
                Privacy Policy
              </Link>
              .
            </>
          ) : (
            <>
              Bằng việc đăng nhập, bạn đồng ý với{" "}
              <Link href="/legal/terms" className="font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400">
                Điều khoản sử dụng
              </Link>{" "}
              và{" "}
              <Link href="/legal/privacy" className="font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-400">
                Chính sách bảo mật
              </Link>{" "}
              của Ôn IELTS.
            </>
          )}
        </p>
      </Card>
    </div>
  );
}
