/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useRef, useState } from "react";
import { useDialogA11y } from "@/components/ui/accessible-dialog";
import dynamic from "next/dynamic";
import Link from "next/link";
import { hideFromPublicNavigation } from "@/lib/public-navigation";
import { shouldShowStudyWithMeWidget } from "@/lib/study-with-me";
import { MascotSlot, TimerSlot } from "./home/widget-slot";
import { AuthHintProvider } from "@/components/auth-hint-context";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Cookie,
  Eye,
  ExternalLink,
  MessageCircle,
  Shield,
  Wrench,
  X,
} from "lucide-react";
import {
  isSafeNavHref,
  isWithinScheduleWindow,
} from "@/lib/appearance-runtime";
import {
  OPEN_COOKIE_SETTINGS_EVENT,
  readAnalyticsConsent,
  writeAnalyticsConsent,
} from "@/lib/cookie-consent";
import { getVietnamDateString } from "@/lib/utils";
import type { SiteAppearanceConfig } from "@/lib/appearance-shared";

interface SiteWidgetsProps {
  widgets: SiteAppearanceConfig["widgets"];
  authenticated?: boolean;
  userId?: string | null;
  isAdmin: boolean;
  isPreviewingDraft: boolean;
  locale: string;
  serverNowMs: number;
  children: React.ReactNode;
}

const HomeMascot = dynamic(() => import("./home-mascot"), { ssr: false });
const StudyWithMeWidget = dynamic(() => import("./study-with-me-widget"), { ssr: false });

const POPUP_SESSION_KEY = "onielts_popup_seen_session_v1";
const POPUP_DAY_KEY = "onielts_popup_seen_day_v1";

function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

function isVocabularyRoute(pathname: string) {
  return (
    pathname === "/vocabulary" ||
    pathname.startsWith("/vocabulary/") ||
    pathname === "/flashcards" ||
    pathname.startsWith("/flashcards/")
  );
}

export function SiteWidgets({
  widgets,
  authenticated = true,
  userId = null,
  isAdmin,
  isPreviewingDraft,
  locale,
  serverNowMs,
  children,
}: SiteWidgetsProps) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const isEn = locale === "en";

  const adminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdminOrAuthRoute =
    adminRoute ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/");

  // Suppress floating overlays/popups/cookie banners inside timed IELTS exam rooms so they never block submit or palette bars
  const isExamRoomRoute =
    pathname === "/daily-exam" ||
    pathname === "/demo/writing" ||
    pathname.startsWith("/demo/writing/") ||
    (pathname.startsWith("/tests/") &&
      pathname !== "/tests/reading" &&
      pathname !== "/tests/listening") ||
    (pathname.startsWith("/writing/") &&
      pathname !== "/writing/exercises" &&
      pathname !== "/writing/generator") ||
    (pathname.startsWith("/speaking/") && pathname !== "/speaking/generator");

  const suppressOverlays = isAdminOrAuthRoute || isExamRoomRoute;

  const [mascotSlot, setMascotSlot] = useState<HTMLDivElement | null>(null);
  const [timerSlot, setTimerSlot] = useState<HTMLDivElement | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [cookieOpen, setCookieOpen] = useState(false);
  const [exitingPreview, setExitingPreview] = useState(false);

  const effectivePopupOpen = !suppressOverlays && popupOpen;
  const effectiveCookieOpen = !suppressOverlays && cookieOpen;
  const popupDialogRef = useRef<HTMLDivElement | null>(null);
  const popupCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  // POST-047: Use Vietnam date (UTC+7) rather than UTC for once-per-day popup frequency.
  const todayKey = getVietnamDateString(new Date(serverNowMs));

  const bannerActive =
    !suppressOverlays &&
    !bannerDismissed &&
    widgets.topBanner.enabled &&
    isWithinScheduleWindow(
      widgets.topBanner.startsAt,
      widgets.topBanner.endsAt,
      serverNowMs
    );

  const popupScheduled =
    !suppressOverlays &&
    widgets.popup.enabled &&
    isWithinScheduleWindow(
      widgets.popup.startsAt,
      widgets.popup.endsAt,
      serverNowMs
    );

  const popupSignature = `${widgets.popup.titleVi}|${widgets.popup.bodyVi}|${widgets.popup.ctaHref}`;

  useEffect(() => {
    if (!popupScheduled) return;
    // Defer promotional modal past Mobile LCP window (4.5s) to protect Core Web Vitals
    const timer = setTimeout(() => {
      try {
        if (widgets.popup.frequency === "once_per_session") {
          if (sessionStorage.getItem(POPUP_SESSION_KEY) === popupSignature) return;
        } else {
          if (localStorage.getItem(POPUP_DAY_KEY) === `${todayKey}:${popupSignature}`) return;
        }
        setPopupOpen(true);
      } catch {
        setPopupOpen(true);
      }
    }, 4500);
    return () => clearTimeout(timer);
  }, [popupScheduled, widgets.popup.frequency, popupSignature, todayKey]);

  useEffect(() => {
    const onOpenSettings = () => setCookieOpen(true);
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, onOpenSettings);
    if (suppressOverlays) {
      return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, onOpenSettings);
    }
    // Defer cookie banner slightly past initial paint so Mobile LCP & CLS stay unaffected
    const timer = setTimeout(() => {
      if (readAnalyticsConsent() === null) {
        setCookieOpen(true);
      }
    }, 2200);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, onOpenSettings);
    };
  }, [suppressOverlays]);

  const dismissPopup = () => {
    setPopupOpen(false);
    try {
      if (widgets.popup.frequency === "once_per_session") {
        sessionStorage.setItem(POPUP_SESSION_KEY, popupSignature);
      } else {
        localStorage.setItem(POPUP_DAY_KEY, `${todayKey}:${popupSignature}`);
      }
    } catch {
      // ignore storage failure
    }
  };

  useDialogA11y({
    open: Boolean(
      effectivePopupOpen &&
        (widgets.popup.titleVi ||
          widgets.popup.titleEn ||
          widgets.popup.bodyVi ||
          widgets.popup.bodyEn)
    ),
    containerRef: popupDialogRef,
    initialFocusRef: popupCloseBtnRef,
    onClose: dismissPopup,
  });

  const acceptCookies = () => {
    setCookieOpen(false);
    writeAnalyticsConsent("granted");
  };

  const denyCookies = () => {
    setCookieOpen(false);
    writeAnalyticsConsent("denied");
  };

  const exitDraftPreview = async () => {
    setExitingPreview(true);
    try {
      await fetch("/api/admin/appearance/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      router.refresh();
    } finally {
      setExitingPreview(false);
    }
  };

  // =========================================================================
  // MAINTENANCE MODE GATE (Public blocked; Admin & /admin & /auth ALWAYS allowed)
  // =========================================================================
  if (widgets.maintenance.enabled && !isAdmin && !isAdminOrAuthRoute) {
    const mTitle = isEn
      ? widgets.maintenance.titleEn || widgets.maintenance.titleVi
      : widgets.maintenance.titleVi;
    const mMessage = isEn
      ? widgets.maintenance.messageEn || widgets.maintenance.messageVi
      : widgets.maintenance.messageVi;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-16 text-center dark:bg-slate-950">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Wrench className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {mTitle}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {mMessage}
            </p>
          </div>
          {widgets.maintenance.expectedReturnText && (
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-1.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <span>
                {isEn ? "Expected return:" : "Dự kiến hoạt động lại:"}{" "}
                {widgets.maintenance.expectedReturnText}
              </span>
            </div>
          )}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <Link
              href="/auth?next=/admin"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300"
            >
              <Shield className="h-3.5 w-3.5" />
              {isEn ? "Administrator Sign In" : "Đăng nhập Quản trị viên"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const bannerText = isEn
    ? widgets.topBanner.textEn || widgets.topBanner.textVi
    : widgets.topBanner.textVi;
  const bannerCtaLabel = isEn
    ? widgets.topBanner.ctaLabelEn || widgets.topBanner.ctaLabelVi
    : widgets.topBanner.ctaLabelVi;
  const bannerHref =
    widgets.topBanner.href && isSafeNavHref(widgets.topBanner.href) && !hideFromPublicNavigation(widgets.topBanner.href)
      ? widgets.topBanner.href.trim()
      : "";
  const bannerBg = /^#[0-9A-Fa-f]{6}$/.test(widgets.topBanner.bgColor)
    ? widgets.topBanner.bgColor
    : "#047857";

  const messengerUrl =
    widgets.floatingChat.messengerUrl &&
    isExternalHref(widgets.floatingChat.messengerUrl)
      ? widgets.floatingChat.messengerUrl.trim()
      : "";
  const zaloUrl =
    widgets.floatingChat.zaloUrl && isExternalHref(widgets.floatingChat.zaloUrl)
      ? widgets.floatingChat.zaloUrl.trim()
      : "";
  const showFloatingChat =
    !suppressOverlays &&
    widgets.floatingChat.enabled &&
    Boolean(messengerUrl || zaloUrl);

  const popupTitle = isEn
    ? widgets.popup.titleEn || widgets.popup.titleVi
    : widgets.popup.titleVi;
  const popupBody = isEn
    ? widgets.popup.bodyEn || widgets.popup.bodyVi
    : widgets.popup.bodyVi;
  const popupCtaLabel = isEn
    ? widgets.popup.ctaLabelEn || widgets.popup.ctaLabelVi
    : widgets.popup.ctaLabelVi;
  const popupCtaHref =
    widgets.popup.ctaHref && isSafeNavHref(widgets.popup.ctaHref) && !hideFromPublicNavigation(widgets.popup.ctaHref)
      ? widgets.popup.ctaHref.trim()
      : "";

  const defaultCookieTextVi =
    "Ôn IELTS chỉ sử dụng cookie thiết yếu để duy trì phiên đăng nhập. Bạn có thể chọn bật thêm cookie phân tích (GA4) để giúp chúng tôi cải thiện chất lượng luyện thi.";
  const defaultCookieTextEn =
    "Ôn IELTS uses essential cookies to keep your study session signed in. You can optionally enable analytics cookies (GA4) to help us improve practice tools.";
  const cookieText = isEn
    ? widgets.cookieBanner.textEn || widgets.cookieBanner.textVi || defaultCookieTextEn
    : widgets.cookieBanner.textVi || defaultCookieTextVi;
  const cookieAcceptLabel = isEn
    ? widgets.cookieBanner.acceptLabelEn || "Accept analytics"
    : widgets.cookieBanner.acceptLabelVi || "Đồng ý phân tích";
  const cookiePolicyHref =
    widgets.cookieBanner.policyHref && isSafeNavHref(widgets.cookieBanner.policyHref)
      ? widgets.cookieBanner.policyHref.trim()
      : "/legal/privacy";

  return (
    <AuthHintProvider authenticated={authenticated} userId={userId}>
      {/* Admin Draft Preview Bar */}
      {isPreviewingDraft && isAdmin && (
        <div data-preview-bar="" className={`${adminRoute ? "relative" : "sticky top-0"} z-50 flex flex-wrap items-center justify-center gap-3 bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm`}>
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5" />
            {isEn
              ? "Draft Preview Mode active — Visitors still see the published version."
              : "Đang xem trước bản Nháp (Giao diện & Trang chủ) — Khách vẫn thấy bản đã xuất bản."}
          </span>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/appearance"
              className="rounded-lg bg-white/15 px-2.5 py-1 hover:bg-white/25"
            >
              {isEn ? "Back to Editor" : "Quay lại chỉnh sửa"}
            </Link>
            <button
              type="button"
              disabled={exitingPreview}
              onClick={exitDraftPreview}
              className="rounded-lg bg-white px-2.5 py-1 text-indigo-700 hover:bg-indigo-50 cursor-pointer disabled:opacity-60"
            >
              {exitingPreview
                ? "..."
                : isEn
                ? "Exit Preview"
                : "Thoát xem trước"}
            </button>
          </div>
        </div>
      )}

      {/* Admin Maintenance Reminder Bar */}
      {widgets.maintenance.enabled && isAdmin && !isAdminOrAuthRoute && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            {isEn
              ? "Maintenance Mode is ON — Public visitors see the maintenance screen; Admin has full access."
              : "Chế độ Bảo trì đang BẬT — Khách ngoài đang thấy màn hình bảo trì, Admin vẫn vào bình thường."}
          </span>
          <Link
            href="/admin/appearance"
            className="rounded-md bg-slate-950/15 px-2 py-0.5 underline hover:bg-slate-950/25"
          >
            {isEn ? "Manage in Admin" : "Tắt trong Admin"}
          </Link>
        </div>
      )}

      {/* Scheduled Top Announcement Banner */}
      {bannerActive && bannerText && (
        <div
          style={{ backgroundColor: bannerBg }}
          className="relative px-10 py-2 text-center text-sm font-semibold text-white"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2">
            <span>{bannerText}</span>
            {bannerHref && bannerCtaLabel &&
              (isExternalHref(bannerHref) ? (
                <a
                  href={bannerHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-0.5 text-sm font-bold hover:bg-white/30"
                >
                  {bannerCtaLabel}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <Link
                  href={bannerHref}
                  className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-0.5 text-sm font-bold hover:bg-white/30"
                >
                  {bannerCtaLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ))}
          </div>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label={isEn ? "Dismiss banner" : "Đóng thông báo"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <MascotSlot value={setMascotSlot}>
        <TimerSlot value={setTimerSlot}>{children}</TimerSlot>
      </MascotSlot>

      {!suppressOverlays && !effectivePopupOpen && !effectiveCookieOpen && !isVocabularyRoute(pathname) && shouldShowStudyWithMeWidget(pathname) && (
        <>
          <HomeMascot en={isEn} slot={mascotSlot} />
          <StudyWithMeWidget
            slot={timerSlot}
            en={isEn}
            liftBottom={showFloatingChat}
          />
        </>
      )}

      {/* Scheduled Popup Notice */}
      {effectivePopupOpen && (popupTitle || popupBody) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          onClick={dismissPopup}
          role="dialog"
          aria-modal="true"
          aria-label={popupTitle || "Notice"}
        >
          <div
            ref={popupDialogRef}
            tabIndex={-1}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              ref={popupCloseBtnRef}
              type="button"
              onClick={dismissPopup}
              aria-label={isEn ? "Close" : "Đóng"}
              className="absolute right-3 top-3 z-10 flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-white/90 text-slate-600 shadow-sm hover:bg-slate-100 dark:bg-slate-800/90 dark:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            {widgets.popup.imageUrl && isSafeNavHref(widgets.popup.imageUrl) && (
              <div className="h-44 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                <img
                  src={widgets.popup.imageUrl}
                  alt={popupTitle}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="p-6 space-y-3">
              {popupTitle && (
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {popupTitle}
                </h2>
              )}
              {popupBody && (
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {popupBody}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={dismissPopup}
                  className="rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {isEn ? "Later" : "Để sau"}
                </button>
                {popupCtaHref && popupCtaLabel &&
                  (isExternalHref(popupCtaHref) ? (
                    <a
                      href={popupCtaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={dismissPopup}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                    >
                      {popupCtaLabel}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <Link
                      href={popupCtaHref}
                      onClick={dismissPopup}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800"
                    >
                      {popupCtaLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Messenger & Zalo Buttons (bottom-left to avoid overlapping Mentor button on bottom-right) */}
      {showFloatingChat && (
        <div
          className={`fixed left-5 z-40 flex flex-col gap-2.5 transition-all ${
            effectiveCookieOpen && cookieText ? "bottom-28 sm:bottom-5" : "bottom-5"
          }`}
          aria-label={
            isEn
              ? widgets.floatingChat.tooltipEn || "Support Chat"
              : widgets.floatingChat.tooltipVi || "Nhắn tin hỗ trợ"
          }
        >
          {messengerUrl && (
            <a
              href={messengerUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={
                isEn
                  ? `Messenger — ${widgets.floatingChat.tooltipEn || "Chat with Support"}`
                  : `Messenger — ${widgets.floatingChat.tooltipVi || "Nhắn tin hỗ trợ"}`
              }
              className="group inline-flex items-center gap-2 rounded-full bg-blue-600 px-3.5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:scale-105 hover:bg-blue-700"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Messenger</span>
            </a>
          )}
          {zaloUrl && (
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={
                isEn
                  ? `Zalo — ${widgets.floatingChat.tooltipEn || "Chat with Support"}`
                  : `Zalo — ${widgets.floatingChat.tooltipVi || "Nhắn tin hỗ trợ"}`
              }
              className="group inline-flex items-center gap-2 rounded-full bg-sky-700 px-3.5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:scale-105 hover:bg-sky-800"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-xs font-black text-sky-800">
                Z
              </span>
              <span className="hidden sm:inline">Zalo</span>
            </a>
          )}
        </div>
      )}

      {/* Cookie Consent Banner (MASTER-052: Equal Reject/Essential vs Accept Analytics) */}
      {effectiveCookieOpen && cookieText && (
        <div
          role="dialog"
          aria-label={isEn ? "Cookie preferences" : "Tùy chọn cookie"}
          className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              <Cookie className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <p>
                {cookieText}{" "}
                <Link
                  href={cookiePolicyHref}
                  className="font-semibold text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-300"
                >
                  {isEn ? "Privacy Policy" : "Chính sách bảo mật"}
                </Link>
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={denyCookies}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {isEn ? "Essential only" : "Chỉ dùng thiết yếu"}
              </button>
              <button
                type="button"
                onClick={acceptCookies}
                className="rounded-xl bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {cookieAcceptLabel || (isEn ? "Accept analytics" : "Đồng ý phân tích")}
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthHintProvider>
  );
}
