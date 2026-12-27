/* eslint-disable @next/next/no-img-element */
import React from "react";
import Image from "next/image";
import {
  BookMarked,
  BookOpen,
  GraduationCap,
  Headphones,
  Mic,
  PenTool,
  Sparkles,
} from "lucide-react";

export type BlogCoverThemeKey =
  | "reading"
  | "listening"
  | "writing"
  | "speaking"
  | "vocabulary"
  | "guide";

export interface BlogCoverTheme {
  key: BlogCoverThemeKey;
  gradientClass: string;
  accentClass: string;
  badgeClass: string;
  tagLabel: string;
}

const GENERIC_COVER_PATTERN = /(?:^|\/)og-default\.(?:png|jpe?g|webp)(?:[?#].*)?$/i;

/**
 * Returns true when a blog post has no dedicated cover or still references the
 * generic site-wide `/og-default.png` fallback image.
 */
export function isGenericBlogCover(url?: string | null): boolean {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return true;
  return GENERIC_COVER_PATTERN.test(trimmed);
}

/**
 * Resolves a distinct editorial cover palette based on article category & slug
 * so blog listings don't repeat identical placeholder thumbnails.
 */
export function resolveBlogCoverTheme(
  category?: string | null,
  slug?: string | null
): BlogCoverTheme {
  const haystack = `${category ?? ""} ${slug ?? ""}`.toLowerCase();

  if (/\breading\b|đọc|doc-hieu/.test(haystack)) {
    return {
      key: "reading",
      gradientClass:
        "from-emerald-700 via-teal-700 to-emerald-900 dark:from-emerald-900 dark:via-teal-950 dark:to-slate-950",
      accentClass: "text-emerald-200",
      badgeClass: "bg-emerald-950/40 text-emerald-100 border-emerald-300/30",
      tagLabel: "IELTS Reading",
    };
  }
  if (/\blistening\b|\bdictation\b|nghe|chinh-ta/.test(haystack)) {
    return {
      key: "listening",
      gradientClass:
        "from-sky-700 via-blue-700 to-indigo-900 dark:from-sky-900 dark:via-blue-950 dark:to-slate-950",
      accentClass: "text-sky-200",
      badgeClass: "bg-sky-950/40 text-sky-100 border-sky-300/30",
      tagLabel: "IELTS Listening",
    };
  }
  if (/\bwriting\b|\btask\s*[12]\b|viết|viet-luan/.test(haystack)) {
    return {
      key: "writing",
      gradientClass:
        "from-violet-700 via-indigo-700 to-slate-900 dark:from-violet-900 dark:via-indigo-950 dark:to-slate-950",
      accentClass: "text-violet-200",
      badgeClass: "bg-violet-950/40 text-violet-100 border-violet-300/30",
      tagLabel: "IELTS Writing",
    };
  }
  if (/\bspeaking\b|\bpronunciation\b|nói|phat-am/.test(haystack)) {
    return {
      key: "speaking",
      gradientClass:
        "from-amber-600 via-orange-600 to-rose-800 dark:from-amber-900 dark:via-orange-950 dark:to-slate-950",
      accentClass: "text-amber-100",
      badgeClass: "bg-amber-950/35 text-amber-50 border-amber-200/30",
      tagLabel: "IELTS Speaking",
    };
  }
  if (/\bvocab|\bgrammar\b|từ vựng|tu-vung|ngữ pháp|ngu-phap/.test(haystack)) {
    return {
      key: "vocabulary",
      gradientClass:
        "from-rose-700 via-pink-700 to-purple-900 dark:from-rose-900 dark:via-pink-950 dark:to-slate-950",
      accentClass: "text-rose-200",
      badgeClass: "bg-rose-950/40 text-rose-100 border-rose-300/30",
      tagLabel: "Vocabulary & Grammar",
    };
  }

  return {
    key: "guide",
    gradientClass:
      "from-teal-700 via-emerald-700 to-cyan-900 dark:from-teal-900 dark:via-emerald-950 dark:to-slate-950",
    accentClass: "text-teal-200",
    badgeClass: "bg-teal-950/40 text-teal-100 border-teal-300/30",
    tagLabel: "IELTS Study Guide",
  };
}

function ThemeIcon({
  themeKey,
  className,
}: {
  themeKey: BlogCoverThemeKey;
  className?: string;
}) {
  switch (themeKey) {
    case "reading":
      return <BookOpen className={className} aria-hidden />;
    case "listening":
      return <Headphones className={className} aria-hidden />;
    case "writing":
      return <PenTool className={className} aria-hidden />;
    case "speaking":
      return <Mic className={className} aria-hidden />;
    case "vocabulary":
      return <BookMarked className={className} aria-hidden />;
    default:
      return <GraduationCap className={className} aria-hidden />;
  }
}

export interface BlogCoverProps {
  coverImageUrl?: string | null;
  alt: string;
  title: string;
  category?: string | null;
  slug?: string | null;
  isEn?: boolean;
  variant?: "card" | "compact" | "hero";
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
}

function canUseNextImage(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith("/")) return true;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    return (
      host.endsWith(".supabase.co") ||
      host.endsWith(".r2.dev") ||
      host.endsWith(".ytimg.com") ||
      host === "img.youtube.com"
    );
  } catch {
    return false;
  }
}

export function BlogCover({
  coverImageUrl,
  alt,
  title,
  category,
  slug,
  isEn = false,
  variant = "card",
  loading = "lazy",
  fetchPriority,
}: BlogCoverProps) {
  const containerClass =
    variant === "compact"
      ? "h-36 w-full overflow-hidden bg-slate-100 dark:bg-slate-900"
      : "aspect-[1200/630] w-full overflow-hidden bg-slate-100 dark:bg-slate-900";

  if (!isGenericBlogCover(coverImageUrl)) {
    const imgClass =
      variant === "card"
        ? "h-full w-full object-cover transition duration-300 hover:scale-[1.03]"
        : "h-full w-full object-cover";
    if (canUseNextImage(coverImageUrl!)) {
      return (
        <div className={containerClass}>
          <Image
            src={coverImageUrl!}
            alt={alt}
            width={1200}
            height={630}
            sizes={
              variant === "hero"
                ? "(max-width: 768px) 100vw, 768px"
                : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 380px"
            }
            priority={variant === "hero" || fetchPriority === "high"}
            className={imgClass}
          />
        </div>
      );
    }
    return (
      <div className={containerClass}>
        <img
          src={coverImageUrl!}
          alt={alt}
          width={1200}
          height={630}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          className={imgClass}
        />
      </div>
    );
  }

  const theme = resolveBlogCoverTheme(category, slug);
  const displayCategory = category?.trim() || theme.tagLabel;
  const isCompact = variant === "compact";
  const isHero = variant === "hero";

  return (
    <div
      role="img"
      aria-label={alt}
      data-blog-cover-theme={theme.key}
      className={`${containerClass} @container/cover relative flex flex-col justify-between bg-gradient-to-br ${theme.gradientClass} text-white select-none ${
        isHero
          ? "min-h-[180px] p-6 sm:p-9"
          : isCompact
          ? "p-3.5"
          : "min-h-[156px] p-3.5 @[280px]/cover:p-5"
      }`}
    >
      {/* Subtle geometric accent */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-8 -bottom-8 opacity-15"
      >
        <ThemeIcon
          themeKey={theme.key}
          className={isHero ? "h-44 w-44" : isCompact ? "h-24 w-24" : "h-32 w-32"}
        />
      </div>

      <div className="relative flex min-w-0 items-center justify-between gap-2">
        <span
          className={`inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-bold backdrop-blur-xs ${theme.badgeClass}`}
        >
          <ThemeIcon themeKey={theme.key} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{displayCategory}</span>
        </span>
        <span
          className={`hidden @[250px]/cover:inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-sm font-semibold opacity-95 ${theme.accentClass}`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {isEn ? "Ôn IELTS · Onie" : "Ôn IELTS · Onie"}
        </span>
      </div>

      <div className="relative min-w-0 space-y-1">
        <p
          className={`line-clamp-2 font-extrabold tracking-tight text-white drop-shadow-xs ${
            isHero
              ? "text-xl sm:text-3xl leading-tight max-w-2xl"
              : isCompact
              ? "text-sm leading-snug"
              : "text-sm @[300px]/cover:text-base leading-snug"
          }`}
        >
          {title}
        </p>
        {!isCompact && (
          <p className={`hidden @[260px]/cover:block truncate text-sm font-medium opacity-90 ${theme.accentClass}`}>
            {isEn
              ? "Smart IELTS practice with Onie"
              : "Tự học IELTS chuẩn bài thi cùng Onie"}
          </p>
        )}
      </div>
    </div>
  );
}
