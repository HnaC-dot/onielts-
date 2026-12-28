"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  ChevronDown,
  Crown,
  Gift,
  Globe,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Shield,
  Sparkles,
  Sun,
  Target,
  Trophy,
  User,
  X,
} from "lucide-react";
import { BrandLogo } from "./brand-logo";
import { PublicMenuIcon as DynamicMenuIcon } from "./public-menu-icon";
import { buttonVariants } from "./ui/button";
import { useDialogA11y } from "./ui/accessible-dialog";
import { invalidateCompletedTestsCache } from "./exam/completed-test-badge";
import {
  DEFAULT_BRANDING_CONFIG,
  DEFAULT_PUBLIC_HEADER_MENU,
  isSafeNavHref,
} from "@/lib/appearance-runtime";
import type { BrandingConfig, PublicHeaderMenuItem } from "@/lib/appearance-shared";
import { internalNavigationPath, LISTENING_HUB } from "@/lib/public-navigation";
import type { AuthResolutionStatus, SessionUser } from "@/lib/types";
import { NavigationLayer, publicDesktopLinks, siteHeaderVariant, useSearchViewport } from "./site-navigation";
import styles from "./site-navigation.module.css";

interface SiteHeaderProps {
  user: SessionUser | null;
  authStatus?: AuthResolutionStatus;
  branding?: BrandingConfig;
  headerMenu?: PublicHeaderMenuItem[];
}

interface SearchResult {
  title: string;
  href: string;
  category: string;
}

const DESKTOP_LINK_LIMIT = 6;

function isExternalUrl(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

export function SiteHeader({
  user,
  authStatus,
  branding = DEFAULT_BRANDING_CONFIG,
  headerMenu = DEFAULT_PUBLIC_HEADER_MENU,
}: SiteHeaderProps) {
  const t = useTranslations("nav");
  const locale = useLocale();
  const isEn = locale === "en";
  const router = useRouter();
  const pathname = usePathname();
  const headerVariant = siteHeaderVariant(pathname);
  const isPublic = headerVariant === "public";
  const searchLabel = isEn ? "Search" : "Tìm kiếm";
  const accountLabel = isEn ? "Account menu" : "Menu tài khoản";
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [expandedMobileId, setExpandedMobileId] = useState<string | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [resolvedSearchQuery, setResolvedSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchIdx, setSearchIdx] = useState(0);
  const searchDialogRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchItemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const searchKeyboardNavRef = useRef(false);

  const quickCommandItems: SearchResult[] = [
    {
      title: isEn ? "Full 4-Skill Mock Test & TRF" : "Thi thử 4 Kỹ năng & Phiếu TRF",
      href: "/mock-test",
      category: isEn ? "Mock Test" : "Thi thử",
    },
    {
      title: isEn ? "Mistake Notebook & Mini Drill" : "Sổ tay lỗi sai & Luyện tập nhanh",
      href: "/mistakes",
      category: isEn ? "Review" : "Ôn lỗi sai",
    },
    {
      title: isEn ? "Daily IELTS Exam" : "Đề thi IELTS mỗi ngày",
      href: "/daily-exam",
      category: isPublic && !isEn ? "Mỗi ngày" : "Daily",
    },
    {
      title: isEn ? "IELTS Reading Practice Tests" : "Kho đề IELTS Reading",
      href: "/tests/reading",
      category: "Reading",
    },
    {
      title: isEn ? "IELTS Listening Practice Tests" : "Kho đề IELTS Listening",
      href: "/tests/listening",
      category: "Listening",
    },
    {
      title: isEn ? "Writing Room — Onie AI Grading" : "Phòng luyện Writing chấm AI",
      href: "/writing",
      category: "Writing",
    },
    {
      title: isEn ? "Speaking Room — Examiner & Pronunciation" : "Phòng luyện Speaking & Phát âm",
      href: "/speaking",
      category: "Speaking",
    },
    {
      title: isEn ? "Reading Vocabulary with Onie (Cam 21)" : "Từ vựng IELTS Reading — Săn từ cùng Onie",
      href: "/vocabulary",
      category: isPublic && !isEn ? "Từ vựng" : "Vocab",
    },
    {
      title: isEn ? "VocabLoop (FSRS Spaced Repetition)" : "VocabLoop — Trạm Sạc Từ (FSRS & Lật thẻ 3D)",
      href: "/flashcards",
      category: isPublic && !isEn ? "Từ vựng" : "Vocab",
    },
    {
      title: isEn ? "90s Quiz: Your IELTS Archetype" : isPublic ? "Bạn thuộc hệ IELTS nào?" : "Mini-test 90s: Bạn thuộc hệ IELTS nào?",
      href: "/he-ielts",
      category: isPublic && !isEn ? "Trắc nghiệm" : "Quiz",
    },
    {
      title: isEn ? "Monthly IELTS Wrapped Story" : "IELTS Wrapped hàng tháng",
      href: "/wrapped",
      category: isPublic && !isEn ? "Tổng kết" : "Wrapped",
    },
    {
      title: isEn ? "IELTS Band Score Calculator" : "Công cụ tính điểm Band IELTS",
      href: "/band-calculator",
      category: isEn ? "Tool" : "Công cụ",
    },
  ];
  const trimmedSearchQuery = searchQuery.trim();
  const isShowingQuickCommands = trimmedSearchQuery.length === 0;
  const isSearchPending =
    !isShowingQuickCommands &&
    (isSearching || resolvedSearchQuery !== trimmedSearchQuery);
  const displayedPaletteItems = isShowingQuickCommands
    ? quickCommandItems
    : isSearchPending
    ? []
    : searchResults;
  const activeSearchIdx = Math.min(searchIdx, Math.max(0, displayedPaletteItems.length - 1));

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchResults([]);
    setResolvedSearchQuery("");
    setIsSearching(false);
    setSearchError("");
    setSearchIdx(0);
  };

  useSearchViewport(isPublic && searchOpen, searchDialogRef);

  useDialogA11y({
    open: searchOpen,
    containerRef: searchDialogRef,
    initialFocusRef: searchInputRef,
    onClose: closeSearch,
    handleEscape: false,
  });

  useEffect(() => {
    // Close mobile menu and dropdowns on any route change (#23)
    const rafId = window.requestAnimationFrame(() => {
      setMobileOpen(false);
      setOpenMenuId(null);
      setAvatarOpen(false);
      setExpandedMobileId(null);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen || !searchKeyboardNavRef.current) return;
    searchKeyboardNavRef.current = false;
    searchItemRefs.current[activeSearchIdx]?.scrollIntoView({
      block: "nearest",
    });
  }, [activeSearchIdx, searchOpen, displayedPaletteItems.length]);

  const headerRef = useRef<HTMLDivElement>(null);
  const drawerToggleRef = useRef<HTMLButtonElement>(null);

  const isFlashcardsLink = (href: string) => {
    const path = internalNavigationPath(href);
    return path === "/flashcards" || path?.startsWith("/flashcards/");
  };
  const isNavHrefActive = (
    href: string,
    includeFlashcardsInVocab = true
  ): boolean => {
    const targetPath = internalNavigationPath(href);
    if (!targetPath) return false;
    if (targetPath === "/") return pathname === "/";
    if (targetPath === LISTENING_HUB) {
      return pathname === LISTENING_HUB || pathname.startsWith("/videos/") ||
        (isPublic && (pathname === "/dictation" || pathname.startsWith("/dictation/")));
    }
    if (targetPath === "/tests/reading" && pathname.startsWith("/tests/")) {
      return pathname === "/tests/reading" || pathname.includes("reading");
    }
    if (targetPath === "/tests/listening" && pathname.startsWith("/tests/")) {
      return pathname === "/tests/listening" || pathname.includes("listening");
    }
    if (targetPath === "/vocabulary") {
      return (
        pathname === "/vocabulary" ||
        pathname.startsWith("/vocabulary/") ||
        (includeFlashcardsInVocab &&
          (pathname === "/flashcards" || pathname.startsWith("/flashcards/")))
      );
    }
    return pathname === targetPath || pathname.startsWith(`${targetPath}/`);
  };
  // Keep /flashcards out of the public top navbar (avoid crawl waste on disallowed/noindex route);
  // signed-in learners access Flashcards directly inside their user menu & mobile drawer.
  const visibleNavItems = headerMenu
    .filter(
      (item) =>
        item.visible &&
        isSafeNavHref(item.href) &&
        !isFlashcardsLink(item.href)
    )
    .map((item) => ({
      ...item,
      children: item.children?.filter(
        (child) => !isFlashcardsLink(child.href)
      ),
    }));
  const desktopLinks = isPublic ? publicDesktopLinks(visibleNavItems) : visibleNavItems;
  // Longer custom headings get the full-width menu instead of ellipses.
  const longLabelIndex = isPublic
    ? desktopLinks.findIndex((item) => (isEn ? item.labelEn || item.labelVi : item.labelVi).length > 20)
    : -1;
  const limit = isPublic ? 4 : DESKTOP_LINK_LIMIT;
  const desktopNavItems = desktopLinks.slice(0, longLabelIndex < 0 ? limit : Math.min(limit, longLabelIndex));
  const longLogin = isPublic && !user && t("login").length > 16;
  const hasExtraNavItems = longLogin || desktopLinks.length > desktopNavItems.length;

  useEffect(() => {
    if (!isPublic || (!mobileOpen && !searchOpen)) return;
    const openedOn = window.location.pathname;
    const previous = document.body.style.overflow;
    const opener = mobileOpen ? drawerToggleRef.current : null;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      if (opener?.isConnected && window.location.pathname === openedOn) opener.focus({ preventScroll: true });
    };
  }, [isPublic, mobileOpen, searchOpen]);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia(isPublic ? "(min-width: 64rem)" : "(min-width: 80rem)");
    const resetMenus = () => {
      setMobileOpen(false);
      setExpandedMobileId(null);
      setOpenMenuId(null);
    };
    desktop.addEventListener("change", resetMenus);
    return () => desktop.removeEventListener("change", resetMenus);
  }, [isPublic]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
        setAvatarOpen(false);
        setMobileOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => {
          if (v) {
            setSearchQuery("");
            setSearchResults([]);
            setResolvedSearchQuery("");
            setIsSearching(false);
            setSearchError("");
            setSearchIdx(0);
          } else {
            setMobileOpen(false);
            setOpenMenuId(null);
            setAvatarOpen(false);
          }
          return !v;
        });
      }
      if (e.key === "Escape") {
        setOpenMenuId(null);
        setAvatarOpen(false);
        setSearchOpen(false);
        setSearchQuery("");
        setSearchResults([]);
        setResolvedSearchQuery("");
        setIsSearching(false);
        setSearchError("");
        setSearchIdx(0);
        if (drawerToggleRef.current?.getAttribute("aria-expanded") === "true") {
          drawerToggleRef.current.focus();
        }
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const query = searchQuery.trim();
    if (query.length === 0) {
      const rafId = window.requestAnimationFrame(() => {
        setSearchResults([]);
        setResolvedSearchQuery("");
        setIsSearching(false);
        setSearchError("");
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    const controller = new AbortController();
    let active = true;
    const startRaf = window.requestAnimationFrame(() => {
      if (active) {
        setIsSearching(true);
        setSearchError("");
      }
    });
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (!active || controller.signal.aborted) return;
          setSearchResults(Array.isArray(data.results) ? data.results : []);
          setResolvedSearchQuery(query);
          setSearchIdx(0);
          setSearchError("");
        } else {
          setSearchResults([]);
          setResolvedSearchQuery(query);
          setSearchError(
            isEn
              ? "Search is temporarily unavailable. Please try again."
              : "Không thể tìm kiếm lúc này. Vui lòng thử lại."
          );
        }
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
        setSearchResults([]);
        setResolvedSearchQuery(query);
        setSearchError(
          isEn
            ? "Network error while searching. Please try again."
            : "Lỗi kết nối khi tìm kiếm. Vui lòng thử lại."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 150);
    return () => {
      active = false;
      window.cancelAnimationFrame(startRaf);
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery, isEn]);

  const toggleLocale = async () => {
    const nextLocale = locale === "vi" ? "en" : "vi";
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: nextLocale }),
      });
    } catch {
      // still reload to reflect any cookie state
    }
    window.location.reload();
  };

  const handleLogout = async () => {
    invalidateCompletedTestsCache();
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
      await createSupabaseBrowserClient()?.auth.signOut();
    } catch {
      // Still clear the server session if the client SDK cannot load or sign out.
    }
    try {
      await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // session cookie clear is best-effort if network drops
    }
    setAvatarOpen(false);
    // Full document navigation guarantees Next.js Client Router Cache (staleTimes.dynamic)
    // and in-memory SPA caches are completely cleared on account switch (MASTER-020 / MASTER-129).
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  };

  const getNavLinkCls = (active: boolean) =>
    `inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg px-2 2xl:px-2.5 py-1.5 text-sm font-medium transition whitespace-nowrap ${
      active
        ? "bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/70 dark:text-emerald-300"
        : "text-slate-700 hover:bg-slate-100 hover:text-emerald-800 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-300"
    }`;

  const roleLabels = isPublic && !isEn
    ? { admin: "Quản trị viên", editor: "Biên tập viên", free: "Miễn phí" }
    : { admin: "Admin", editor: "Editor", free: "Free" };

  const disclosureEvents = isPublic ? {
    onBlur: (event: React.FocusEvent<HTMLDivElement>) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
        setOpenMenuId(null);
        setAvatarOpen(false);
      }
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") event.currentTarget.querySelector("button")?.focus();
    },
  } : {};

  return (
    <>
    <header
      ref={headerRef}
      data-nosnippet=""
      className={`print:hidden sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 ${isPublic ? styles.header : ""}`}
    >
      <div className={`mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-2 px-3 sm:px-6 ${isPublic ? styles.bar : ""}`}>
        <div className="flex min-w-0 flex-1 items-center gap-2 xl:gap-3">
          <Link
            href="/"
            prefetch={false}
            onClick={() => {
              setMobileOpen(false);
              setOpenMenuId(null);
              setAvatarOpen(false);
              setExpandedMobileId(null);
            }}
            className={`shrink-0 xl:max-w-48 ${isPublic ? styles.brand : headerVariant === "admin" ? styles.adminBrand : ""}`}
            aria-label={isPublic ? undefined : branding.siteName || "Ôn IELTS"}
            title={isPublic ? branding.siteName || "Ôn IELTS" : undefined}
            aria-current={pathname === "/" ? "page" : undefined}
          >
            <BrandLogo branding={branding} className="max-w-full [&_img]:max-w-full max-[320px]:[&>span]:hidden" />
          </Link>

          {/* Tablet and narrow windows use the full navigation drawer. */}
          <nav
            className={`hidden min-w-0 items-center gap-0.5 xl:flex ${isPublic ? styles.desktop : ""}`}
            aria-label={isPublic && !isEn ? "Điều hướng chính" : "Main navigation"}
          >
            {desktopNavItems.map((item, idx) => {
              const label = isEn ? item.labelEn || item.labelVi : item.labelVi;
              const visibleChildren = (item.children ?? []).filter(
                (c) => c.visible && isSafeNavHref(c.href)
              );
              const active =
                isNavHrefActive(item.href) ||
                visibleChildren.some((child) => isNavHrefActive(child.href));

              if (visibleChildren.length === 0) {
                if (isExternalUrl(item.href)) {
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={getNavLinkCls(false)}
                      title={label}
                    >
                      <span className="truncate">{label}</span>
                    </a>
                  );
                }
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={getNavLinkCls(active)}
                    title={label}
                  >
                    <span className="truncate">{label}</span>
                  </Link>
                );
              }

              const isOpen = openMenuId === item.id;
              const isWide = visibleChildren.length >= 5;
              const alignRight = idx >= desktopNavItems.length - 2 || (isWide && idx >= 2);
              const triggerId =
                item.id === "hdr-ielts"
                  ? "nav-ielts-trigger"
                  : item.id === "hdr-tools"
                  ? "nav-tools-trigger"
                  : undefined;

              return (
                <div
                  key={item.id}
                  className="relative min-w-0"
                  {...disclosureEvents}
                >
                  <button
                    type="button"
                    id={triggerId}
                    aria-expanded={isOpen}
                    data-active={isPublic && active ? "" : undefined}
                    aria-controls={isPublic ? `site-dropdown-${idx}` : undefined}
                    title={label}
                    onClick={() => {
                      if (isPublic) setAvatarOpen(false);
                      setOpenMenuId(isOpen ? null : item.id);
                    }}
                    className={getNavLinkCls(active) + " cursor-pointer"}
                  >
                    <span className="truncate">{label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {(isOpen || isPublic) && (
                    <div
                      id={isPublic ? `site-dropdown-${idx}` : undefined}
                      hidden={!isOpen}
                      className={`absolute top-full mt-2 rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 ${
                        (isPublic ? idx > 1 && !isWide : alignRight) ? "right-0" : "left-0"
                      } ${isWide ? "w-[480px] p-4" : "w-64 p-2"}`}
                    >
                      {isPublic && item.id !== "public-skills" && (
                        <Link href={item.href} prefetch={false} onClick={() => setOpenMenuId(null)}
                          className="mb-1 flex items-center border-b border-border px-3 pb-1 text-sm font-semibold">
                          {label}
                        </Link>
                      )}
                      <div className={isWide ? "grid grid-cols-2 gap-1.5" : "space-y-0.5"}>
                        {visibleChildren.map((child) => {
                          const cLabel = isEn
                            ? child.labelEn || child.labelVi
                            : child.labelVi;
                          const cDesc = isEn
                            ? child.descEn || child.descVi
                            : child.descVi;
                          const childInner = (
                            <>
                              {child.icon && (
                                <DynamicMenuIcon
                                  name={child.icon}
                                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                  {cLabel}
                                </p>
                                {cDesc && (
                                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                                    {cDesc}
                                  </p>
                                )}
                              </div>
                            </>
                          );

                          if (isExternalUrl(child.href)) {
                            return (
                              <a
                                key={child.id}
                                href={child.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setOpenMenuId(null)}
                                className="flex items-start gap-2.5 rounded-xl px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                              >
                                {childInner}
                              </a>
                            );
                          }
                          return (
                            <Link
                              key={child.id}
                              href={child.href}
                              aria-current={isPublic && isNavHrefActive(child.href) ? "page" : undefined}
                              prefetch={false}
                              onClick={() => setOpenMenuId(null)}
                              className="flex items-start gap-2.5 rounded-xl px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                            >
                              {childInner}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

          </nav>
        </div>

        {/* Right utilities */}
        <div className={`flex shrink-0 items-center gap-1 sm:gap-1.5 ${isPublic ? styles.actions : ""}`}>
          {/* Quick U25 viral quiz pill on wide desktop */}
          {!isPublic && <Link
            href="/he-ielts"
            prefetch={false}
            className={`hidden xl:inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition shrink-0 ${
              isNavHrefActive("/he-ielts")
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-700 dark:hover:text-emerald-300"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <span>{isEn ? "90s Quiz" : "Hệ IELTS 90s"}</span>
          </Link>}

          {/* Search button */}
          <button
            type="button"
            id="header-search-btn"
            aria-haspopup={isPublic ? "dialog" : undefined}
            aria-keyshortcuts={isPublic ? "Control+k Meta+k" : undefined}
            onClick={() => {
              setMobileOpen(false);
              setOpenMenuId(null);
              setAvatarOpen(false);
              setSearchOpen(true);
            }}
            aria-label={isPublic ? searchLabel : t("searchPlaceholder")}
            aria-describedby={isPublic ? "site-search-description" : undefined}
            className="inline-flex h-11 w-11 sm:h-9 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600 transition hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 cursor-pointer shrink-0"
          >
            <Search className="h-4 w-4" />
            <span className="hidden 2xl:inline max-w-[96px] truncate">
              {isPublic ? searchLabel : locale === "vi" ? "Tìm kiếm..." : "Search..."}
            </span>
          </button>

          {isPublic && <span className="sr-only" id="site-search-description">{t("searchPlaceholder")}</span>}

          {/* Language Switcher */}
          <button
            type="button"
            id="header-locale-btn"
            onClick={toggleLocale}
            title={isPublic && !isEn ? "Chuyển sang tiếng Anh" : "Switch Vietnamese / English"}
            aria-label={isPublic ? (isEn ? "EN, switch to Vietnamese" : "VI, chuyển sang tiếng Anh") : undefined}
            className="inline-flex h-11 sm:h-9 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe className="hidden h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 min-[400px]:inline" />
            {locale.toUpperCase()}
          </button>

          {/* Theme toggle (moved into mobile drawer below sm to preserve brand logo space) */}
          <button
            type="button"
            id="header-theme-btn"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label={isPublic && !isEn ? "Đổi giao diện sáng, tối" : "Toggle theme"}
            className="hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 sm:inline-flex dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {mounted && resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          {/* Auth / Avatar menu */}
          {user ? (
            <div className={isPublic ? styles.account : "relative"} {...disclosureEvents}>
              <button
                type="button"
                id="header-avatar-btn"
                aria-label={isPublic ? `${user.full_name}, ${accountLabel}` : accountLabel}
                title={isPublic ? user.full_name : undefined}
                aria-expanded={avatarOpen}
                onClick={() => {
                  if (isPublic) setOpenMenuId(null);
                  setAvatarOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 text-sm font-semibold text-slate-800 hover:bg-slate-50 sm:gap-2 sm:py-1 sm:pl-1.5 sm:pr-2.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 cursor-pointer"
              >
                <span aria-hidden={isPublic || undefined} className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
                  {user.full_name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {user.full_name}
                </span>
                {user.isPremium && <Crown className="h-3.5 w-3.5 text-amber-500" />}
              </button>

              {avatarOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {user.full_name}
                    </p>
                    <p className="truncate text-sm text-slate-600 dark:text-slate-300">{user.email}</p>
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      {user.role === "admin"
                        ? roleLabels.admin
                        : user.role === "editor"
                        ? roleLabels.editor
                        : user.isPremium
                        ? "Premium"
                        : roleLabels.free}
                    </span>
                  </div>
                  <div className="mt-1 space-y-0.5 text-sm">
                    <Link
                      href="/profile"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <User className="h-4 w-4" />
                      {t("profile")}
                    </Link>
                    <Link
                      href="/progress"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <LayoutDashboard className="h-4 w-4" />
                      {t("progress")}
                    </Link>
                    <Link
                      href="/mistakes"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Target className="h-4 w-4 text-amber-500" />
                      {isEn ? "Mistake Notebook" : "Sổ tay lỗi sai"}
                    </Link>
                    <Link
                      href="/flashcards"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Layers className="h-4 w-4 text-emerald-600" />
                      {isEn ? "VocabLoop (FSRS)" : "VocabLoop (Ôn từ)"}
                    </Link>
                    <Link
                      href="/mock-test"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Crown className="h-4 w-4 text-emerald-600" />
                      {isEn ? "4-Skill Mock & TRF" : "Thi thử 4 Kỹ năng & TRF"}
                    </Link>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <Link
                      href="/leaderboard"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Trophy className="h-4 w-4 text-amber-500" />
                      {isEn ? "Leaderboard" : "Bảng xếp hạng"}
                    </Link>
                    <Link
                      href="/wrapped"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="h-4 w-4 text-amber-500" />
                      IELTS Wrapped
                    </Link>
                    <Link
                      href="/he-ielts"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="h-4 w-4 text-emerald-600" />
                      {isEn ? "90s IELTS Archetype" : "Test hệ IELTS 90s"}
                    </Link>
                    <Link
                      href="/referral"
                      onClick={() => setAvatarOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Gift className="h-4 w-4" />
                      {t("referral")}
                    </Link>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    {(user.role === "admin" || user.role === "editor") && (
                      <Link
                        href="/admin"
                        onClick={() => setAvatarOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                      >
                        <Shield className="h-4 w-4" />
                        {t("admin")}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      {t("logout")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : authStatus === "profile_error" ? (
            <Link
              href="/profile"
              aria-label={isPublic ? (isEn ? "Profile error" : "Lỗi tải hồ sơ") : undefined}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {locale === "en" ? "Profile error" : "Lỗi tải hồ sơ"}
              </span>
            </Link>
          ) : (
            <div className={longLogin ? "hidden" : `hidden sm:flex items-center gap-1.5 ${isPublic ? styles.signIn : ""}`}>
              <Link href="/auth" rel="nofollow" prefetch={false} className={buttonVariants({ size: "sm" })}>
                {t("login")}
              </Link>
            </div>
          )}

          {/* Mobile Drawer toggle */}
          <button
            type="button"
            id="header-mobile-menu-btn"
            ref={drawerToggleRef}
            onClick={() => {
              if (isPublic) {
                setOpenMenuId(null);
                setAvatarOpen(false);
              }
              setMobileOpen((v) => !v);
            }}
            data-more={isPublic && hasExtraNavItems ? "" : undefined}
            aria-haspopup={isPublic ? "dialog" : undefined}
            aria-label={mobileOpen ? (isEn ? "Close menu" : "Đóng menu") : (isEn ? "Open menu" : "Mở menu")}
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? "header-navigation-drawer" : undefined}
            className={`inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 dark:border-slate-800 dark:text-slate-200 cursor-pointer ${hasExtraNavItems ? "" : "xl:hidden"}`}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Dynamic Mobile Navigation Drawer */}
      {mobileOpen && (
        <NavigationLayer modal={isPublic} isEn={isEn} close={() => setMobileOpen(false)}>
        <nav
          id="header-navigation-drawer"
          aria-label={isEn ? "All navigation" : "Tất cả mục điều hướng"}
          className={`max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-950 ${hasExtraNavItems ? "" : "xl:hidden"}`}
        >
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            {visibleNavItems.map((item) => {
              const label = isEn ? item.labelEn || item.labelVi : item.labelVi;
              const visibleChildren = (item.children ?? []).filter(
                (c) => c.visible && isSafeNavHref(c.href)
              );
              const isExpanded = expandedMobileId === item.id;

              if (visibleChildren.length > 0) {
                return (
                  <div
                    key={item.id}
                    className="col-span-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={item.href}
                        aria-current={isPublic && isNavHrefActive(item.href, !user) ? "page" : undefined}
                        onClick={() => setMobileOpen(false)}
                        className="flex min-w-0 items-center gap-2 font-semibold text-slate-800 dark:text-slate-100"
                      >
                        <DynamicMenuIcon
                          name={item.icon}
                          className="h-4 w-4 text-emerald-600 shrink-0"
                        />
                        <span className="break-words">{label}</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMobileId(isExpanded ? null : item.id)
                        }
                        aria-label={label}
                        aria-expanded={isExpanded}
                        className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            isExpanded ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                        {visibleChildren.map((child) => (
                          <Link
                            key={child.id}
                            href={child.href}
                            aria-current={isPublic && isNavHrefActive(child.href, !user) ? "page" : undefined}
                            onClick={() => setMobileOpen(false)}
                            className="min-w-0 break-words rounded-lg bg-white px-2.5 py-2 text-sm font-medium text-slate-700 hover:text-emerald-800 dark:bg-slate-950 dark:text-slate-200"
                          >
                            {isEn ? child.labelEn || child.labelVi : child.labelVi}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              if (isExternalUrl(item.href)) {
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-w-0 items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900"
                  >
                    <DynamicMenuIcon
                      name={item.icon}
                      className="h-4 w-4 text-emerald-600 shrink-0"
                    />
                    <span className="min-w-0 break-words">{label}</span>
                  </a>
                );
              }

              const mobileItemActive = isNavHrefActive(item.href, !user);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={mobileItemActive ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-w-0 items-center gap-2 rounded-xl p-3 ${
                    mobileItemActive
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <DynamicMenuIcon
                    name={item.icon}
                    className="h-4 w-4 text-emerald-600 shrink-0"
                  />
                  <span className="min-w-0 break-words">{label}</span>
                </Link>
              );
            })}
            <Link
              href="/he-ielts"
              aria-current={isNavHrefActive("/he-ielts") ? "page" : undefined}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2 rounded-xl p-3 ${
                isNavHrefActive("/he-ielts")
                  ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                  : "bg-slate-50 dark:bg-slate-900"
              }`}
            >
              <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">{isEn ? "90s IELTS Quiz" : "Test hệ IELTS 90s"}</span>
            </Link>
            {user && (
              <>
                <Link
                  href="/progress"
                  aria-current={isNavHrefActive("/progress") ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl p-3 ${
                    isNavHrefActive("/progress")
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="truncate">{t("progress")}</span>
                </Link>
                <Link
                  href="/flashcards"
                  aria-current={isNavHrefActive("/flashcards") ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl p-3 ${
                    isNavHrefActive("/flashcards")
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <Layers className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="truncate">VocabLoop</span>
                </Link>
                <Link
                  href="/wrapped"
                  aria-current={isNavHrefActive("/wrapped") ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl p-3 ${
                    isNavHrefActive("/wrapped")
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="truncate">IELTS Wrapped</span>
                </Link>
                <Link
                  href="/mistakes"
                  aria-current={isNavHrefActive("/mistakes") ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl p-3 ${
                    isNavHrefActive("/mistakes")
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <Target className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="truncate">
                    {isEn ? "Mistakes" : "Sổ tay lỗi sai"}
                  </span>
                </Link>
                <Link
                  href="/mock-test"
                  aria-current={isNavHrefActive("/mock-test") ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-xl p-3 ${
                    isNavHrefActive("/mock-test")
                      ? "bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-900"
                  }`}
                >
                  <Crown className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    {isEn ? "4-Skill Mock" : "Thi thử 4 Kỹ năng"}
                  </span>
                </Link>
              </>
            )}
          </div>

          {/* Mobile quick theme toggle inside drawer */}
          {isPublic && (
            <button className={styles.locale} type="button" onClick={toggleLocale}>
              <Globe className="size-4" aria-hidden />
              {isEn ? "Tiếng Việt" : "English"}
            </button>
          )}
          <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:hidden dark:border-slate-800 dark:bg-slate-900">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {isEn ? "Appearance" : "Giao diện sáng / tối"}
            </span>
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {mounted && resolvedTheme === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  {isEn ? "Light" : "Sáng"}
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  {isEn ? "Dark" : "Tối"}
                </>
              )}
            </button>
          </div>

          {!user && authStatus === "profile_error" ? (
            <div className="mt-3">
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className={buttonVariants({
                  variant: "outline",
                  className:
                    "min-h-11 w-full border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300",
                })}
              >
                <AlertTriangle className="h-4 w-4" />
                {locale === "en" ? "Profile error — Retry" : "Lỗi tải hồ sơ — Thử lại"}
              </Link>
            </div>
          ) : (
            !user && (
              <div className="mt-3 flex gap-2">
                <Link href="/auth" rel="nofollow" prefetch={false} onClick={() => setMobileOpen(false)}
                  className={buttonVariants({ className: "min-h-11 flex-1" })}>
                  {t("login")}
                </Link>
              </div>
            )
          )}
        </nav>
        </NavigationLayer>
      )}
    </header>

      {/* Search / Command Palette Modal (rendered outside backdrop-blur header so fixed inset-0 covers full viewport) */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? "Quick search and navigation" : "Tìm kiếm & điều hướng nhanh"}
          className={`fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-16 sm:pt-20 backdrop-blur-xs ${isPublic ? styles.search : ""}`}
          onClick={closeSearch}
        >
          <div
            ref={searchDialogRef}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <Search className="h-5 w-5 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus={!isPublic}
                aria-label={t("searchPlaceholder")}
                value={searchQuery}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  setSearchQuery(nextValue);
                  setSearchIdx(0);
                  if (nextValue.trim() !== resolvedSearchQuery) {
                    setSearchResults([]);
                  }
                }}
                onKeyDown={(e) => {
                  if (isSearchPending || displayedPaletteItems.length === 0) {
                    if (e.key === "Enter") {
                      e.preventDefault();
                    }
                    return;
                  }
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    searchKeyboardNavRef.current = true;
                    setSearchIdx((prev) => (prev + 1) % displayedPaletteItems.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    searchKeyboardNavRef.current = true;
                    setSearchIdx(
                      (prev) =>
                        (prev - 1 + displayedPaletteItems.length) %
                        displayedPaletteItems.length
                    );
                  } else if (e.key === "Enter") {
                    const target = displayedPaletteItems[activeSearchIdx];
                    if (target) {
                      e.preventDefault();
                      closeSearch();
                      router.push(target.href);
                    }
                  }
                }}
                placeholder={t("searchPlaceholder")}
                className="flex-1 bg-transparent text-sm text-slate-900 focus:outline-none dark:text-white"
              />
              <button
                type="button"
                onClick={closeSearch}
                aria-label={isEn ? "Close search" : "Đóng tìm kiếm"}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-80 overflow-y-auto space-y-1">
              {isPublic && (
                <span role="status" className="sr-only">
                  {displayedPaletteItems[activeSearchIdx]?.title}
                </span>
              )}
              {isShowingQuickCommands && (
                <p className="px-3 pb-1 text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  {isEn ? "Quick Jump" : "Đi nhanh tới"}
                </p>
              )}
              {isSearchPending ? (
                <p
                  role="status"
                  aria-live="polite"
                  className="py-6 text-center text-sm text-slate-600 dark:text-slate-300"
                >
                  {isEn ? "Searching..." : "Đang tìm kiếm..."}
                </p>
              ) : searchError ? (
                <p
                  role="alert"
                  className="py-6 text-center text-sm font-medium text-red-700 dark:text-red-300"
                >
                  {searchError}
                </p>
              ) : displayedPaletteItems.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-600 dark:text-slate-300">
                  {locale === "vi"
                    ? "Không tìm thấy kết quả phù hợp."
                    : "No matching results found."}
                </p>
              ) : (
                displayedPaletteItems.map((item, idx) => (
                  <Link
                    key={item.href + item.title}
                    ref={(el) => {
                      searchItemRefs.current[idx] = el;
                    }}
                    href={item.href}
                    aria-current={idx === activeSearchIdx ? "true" : undefined}
                    onMouseEnter={() => setSearchIdx(idx)}
                    onClick={closeSearch}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                      idx === activeSearchIdx
                        ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span className="min-w-0 font-medium text-slate-800 dark:text-slate-100">
                      {item.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {item.category}
                    </span>
                  </Link>
                ))
              )}
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <span>
                {isEn
                  ? "Use ↑ ↓ to navigate · Enter to open · Esc to close"
                  : "Dùng ↑ ↓ để chọn · Enter để mở · Esc để đóng"}
              </span>
              <span className="hidden sm:inline font-mono">⌘K</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
