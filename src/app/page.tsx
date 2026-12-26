import { ResumeStudy } from "@/components/resume-study";
import { BlogCover } from "@/components/blog-cover";
import { onieFeatureText, onieLabel, oniePost } from "@/lib/onie-copy";
import React from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BookOpen,
  Clock,
  Flame,
  Headphones,
  Mic,
  PenTool,
  Play,
  Star,
  Trophy,
} from "lucide-react";
import {
  getBlogPosts,
  getDailyLeaderboardForDate,
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
  getPronunciationSounds,
  getWritingExercises,
} from "@/lib/db";
import { getAuthState } from "@/lib/auth";
import { getEffectiveAppearance } from "@/lib/cms-appearance";
import { DEFAULT_HOME_SECTIONS, isSafeNavHref, type HomeSectionConfig } from "@/lib/appearance-shared";
import { dictationLessonHref, hideFromPublicNavigation, listeningHubHref } from "@/lib/public-navigation";
import { cn, getVietnamDateString, formatDuration } from "@/lib/utils";
import { getSiteSeoSettings } from "@/lib/site-content";
import { buildPublicPageMetadata } from "@/lib/seo-server";
import { computeTestCounts } from "@/lib/platform-stats";
import { demoEnabled } from "@/content/demo/writing";
import { WritingPreview } from "@/components/demo/writing-preview";
import { HomeActions } from "@/components/home-actions";
import { DailyWarmupCard } from "@/components/habit/daily-warmup-card";
import { OnieCompanionCard } from "@/components/habit/onie-companion-card";
import { getDailyWarmupForDate } from "@/lib/daily-warmup";
import { FREE_LIMITS } from "@/lib/usage-limits";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HorizontalCarouselSection } from "@/components/horizontal-carousel";
import { ForecastClusterStrip } from "@/components/seo/forecast-cluster-strip";

export async function generateMetadata() {
  const seo = await getSiteSeoSettings();
  const homeDescription =
    "Luyện thi IELTS miễn phí trên Ôn IELTS (onielts.vn): đề Cambridge 10–21 & Forecast chuẩn máy tính, giải thích Việt–Anh, chấm Writing & Speaking cùng Onie.";

  return buildPublicPageMetadata({
    title: onieLabel(seo.defaultMetaTitle),
    description: homeDescription,
    pathname: "/",
    keywords: seo.defaultKeywords.map(onieLabel),
    type: "website",
    useAbsoluteTitle: true,
  });
}

const SKILL_META = {
  reading: { label: "Reading", icon: BookOpen, tone: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  listening: { label: "Listening", icon: Headphones, tone: "bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  writing: { label: "Writing", icon: PenTool, tone: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  speaking: { label: "Speaking", icon: Mic, tone: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300" },
} as const;

function safeHref(raw: string | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || !isSafeNavHref(trimmed) || hideFromPublicNavigation(trimmed)) return fallback;
  return trimmed;
}

export default async function HomePage() {
  const vnToday = getVietnamDateString();
  const [t, locale, authState] = await Promise.all([
    getTranslations("home"),
    getLocale(),
    getAuthState(),
  ]);
  const isEn = locale === "en";
  const { config: appearance } = await getEffectiveAppearance(
    authState.user?.role === "admin"
  );

  const enabledSections = appearance.homepage.sections.filter((s) => s.enabled);
  const enabledIds = new Set(enabledSections.map((s) => s.id));

  const [
    publishedTests,
    dailyLeaderboard,
    writingExercises,
    pronunciationSounds,
    dictationLessons,
    learnVideos,
    publishedBlogPosts,
  ] = await Promise.all([
    enabledIds.has("hero") || enabledIds.has("latestTests")
      ? getIeltsTestSummaries(false)
      : Promise.resolve([]),
    enabledIds.has("dailyExam")
      ? getDailyLeaderboardForDate(vnToday)
      : Promise.resolve(null),
    enabledIds.has("writingExercises")
      ? getWritingExercises()
      : Promise.resolve([]),
    enabledIds.has("pronunciation")
      ? getPronunciationSounds()
      : Promise.resolve([]),
    enabledIds.has("hero") || enabledIds.has("dictation")
      ? getDictationLessons()
      : Promise.resolve([]),
    enabledIds.has("hero") || enabledIds.has("videos")
      ? getLearnVideos()
      : Promise.resolve([]),
    enabledIds.has("featuredBlog")
      ? getBlogPosts(false)
      : Promise.resolve([]),
  ]);

  const sortedBlogPosts = [...publishedBlogPosts].sort((a, b) => {
    if (Boolean(a.is_featured) !== Boolean(b.is_featured)) {
      return a.is_featured ? -1 : 1;
    }
    return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
  });
  const testStats = computeTestCounts(publishedTests);
  const dailyWarmup = getDailyWarmupForDate(vnToday);
  const publicWarmupQuestions = dailyWarmup.questions.map((q) => ({
    id: q.id,
    category: q.category,
    badgeVi: q.badgeVi,
    badgeEn: q.badgeEn,
    context: q.context,
    promptVi: q.promptVi,
    promptEn: q.promptEn,
    options: q.options,
  }));
  const userActiveToday =
    authState.user?.last_active_date?.slice(0, 10) === vnToday;

  const pickText = (vi: string | undefined, en: string | undefined, fallback: string) =>
    (isEn ? en || vi : vi) || fallback;

  const renderSection = (sec: HomeSectionConfig) => {
    const title = pickText(sec.titleVi, sec.titleEn, "");
    const subtitle = pickText(sec.subtitleVi, sec.subtitleEn, "");
    const viewAllLabel = pickText(
      sec.viewAllLabelVi,
      sec.viewAllLabelEn,
      t("viewAll")
    );
    const limit = Math.max(1, Math.min(30, sec.limit || 6));

    switch (sec.id) {
      case "hero": {
        const primaryLabel = pickText(
          sec.ctaPrimaryVi,
          sec.ctaPrimaryEn,
          t("ctaPrimary")
        );
        const primaryHref = safeHref(sec.ctaPrimaryHref, "/pricing");
        const secondaryLabel = pickText(
          sec.ctaSecondaryVi,
          sec.ctaSecondaryEn,
          t("ctaSecondary")
        );
        const secondaryHref = safeHref(sec.ctaSecondaryHref, "/tests");
        const defaults = DEFAULT_HOME_SECTIONS.find(section => section.id === "hero");
        const standardActions = primaryHref === "/pricing" && secondaryHref === "/tests"
          && ["Dùng thử Premium", "Try Premium", "Xem giá Premium", "Compare Premium plans"].includes(primaryLabel)
          && ["Làm đề miễn phí ngay", "Start a Free Test"].includes(secondaryLabel);
        const defaultIntro = subtitle === (isEn ? defaults?.subtitleEn : defaults?.subtitleVi);
        const member = authState.user?.isPremium;
        const freeAction = { label: secondaryLabel, href: secondaryHref };
        const upgradeAction = member
          ? { label: isEn ? "Practise Writing" : "Luyện Writing với Onie", href: "/writing" }
          : { label: isEn ? "Compare Premium plans" : "Xem giá Premium", href: "/pricing" };
        const showDemo = demoEnabled();
        const sampleAction = { href: "/demo/writing?from=home", label: isEn ? "See a Writing sample" : "Xem bài chấm Writing mẫu" };

        return (
          <section
            key={sec.id}
            className="border-b border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950"
          >
            <div className={cn("mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-14", !showDemo && "lg:py-20")}>
              <div className="grid items-center gap-6 sm:gap-12 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-7 space-y-4 sm:space-y-6">
                  {showDemo && <p className="hidden text-sm font-semibold text-emerald-800 sm:block dark:text-emerald-300">
                    {isEn ? "4-skill IELTS · Writing & Speaking feedback from Onie AI" : "IELTS 4 kỹ năng · Chấm Writing & Speaking cùng trợ lý AI Onie"}
                  </p>}
                  <h1
                    className="ht-home-h1 text-balance tracking-tight text-slate-900 dark:text-white"
                    data-title-size={sec.titleSize || undefined}
                  >
                    {title || t("heroTitle")}
                  </h1>
                  <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                    {defaultIntro
                      ? isEn
                        ? "Practise computer-delivered Reading & Listening for free. Get reference Band scores and detailed edits from Onie AI for Writing & Speaking."
                        : "Làm đề Reading và Listening chuẩn máy tính miễn phí. Nhận điểm Band tham khảo và sửa lỗi chi tiết từ trợ lý AI Onie cho Writing & Speaking."
                      : subtitle || t("heroSubtitle")}
                  </p>
                  {authState.user && <ResumeStudy key={authState.user.id} owner={authState.user.id} en={isEn} placement="home" />}
                  <HomeActions
                    primary={standardActions ? freeAction : { label: primaryLabel, href: primaryHref }}
                    secondary={
                      standardActions
                        ? authState.user
                          ? { label: isEn ? "View Learning Progress" : "Xem Tiến độ 4 kỹ năng", href: "/progress" }
                          : showDemo
                          ? sampleAction
                          : upgradeAction
                        : freeAction
                    }
                  />
                  {standardActions && !authState.user && (
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {isEn ? "Want to try right away with no sign-in? Open " : "Muốn dùng thử ngay không cần đăng nhập? Mở "}
                      <Link href={listeningHubHref("video")} className="font-semibold text-emerald-800 underline underline-offset-4 hover:text-emerald-900 dark:text-emerald-300">
                        {isEn ? "Video Dictation" : "Video chép chính tả"}
                      </Link>
                      {isEn ? " or explore the quick quizzes below." : " hoặc khám phá mục quiz & tiện ích bên dưới."}
                    </p>
                  )}
                </div>

                {showDemo && <WritingPreview en={isEn} />}
                {/* Keep live platform counts and free practice links available below the sample. */}
                <div className={cn("min-w-0", showDemo ? "lg:col-span-12" : "lg:col-span-5")}>
                  <div className={cn("rounded-3xl border border-slate-200 bg-slate-50/90 p-3 sm:p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900",
                    showDemo && "lg:grid lg:grid-cols-[2fr_1fr] lg:gap-4 lg:p-4")}>
                    <div className={cn("grid grid-cols-2 gap-2.5 sm:gap-4", showDemo && "lg:grid-cols-4")}>
                      <div className="min-w-0 rounded-2xl bg-white p-3 sm:p-4 shadow-xs dark:bg-slate-950">
                        <p className="text-[clamp(1rem,5vw,1.375rem)] leading-tight sm:text-2xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">
                          {testStats.publishedTestCount} <span className="whitespace-nowrap text-sm sm:text-[1em]">{isEn ? "tests" : "đề thi"}</span>
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                          {t("stats.tests")}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-2xl bg-white p-3 sm:p-4 shadow-xs dark:bg-slate-950">
                        <p className="text-[clamp(1rem,5vw,1.375rem)] leading-tight sm:text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                          {testStats.totalObjectiveQuestions.toLocaleString(isEn ? "en-US" : "vi-VN")} <span className="text-sm sm:text-[1em]">{isEn ? "Q" : "câu"}</span>
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                          {t("stats.questions")}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-2xl bg-white p-3 sm:p-4 shadow-xs dark:bg-slate-950">
                        <p className="text-[clamp(1rem,5vw,1.375rem)] leading-tight sm:text-2xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">
                          {dictationLessons.length + learnVideos.length}{" "}
                          <span className="whitespace-nowrap text-sm sm:text-[1em]">{isEn ? "videos" : "video"}</span>
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                          {isEn ? "Listening lessons and videos" : "Bài luyện nghe và video"}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-2xl bg-white p-3 sm:p-4 shadow-xs dark:bg-slate-950">
                        <p className="text-[clamp(1rem,5vw,1.375rem)] leading-tight sm:text-2xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-300">
                          {testStats.maxObjectiveQuestionsPerTest}{" "}
                          <span className="whitespace-nowrap text-sm sm:text-[1em]">{isEn ? "Q/test" : "câu/đề"}</span>
                        </p>
                        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
                          {t("stats.fullFormat")}
                        </p>
                      </div>
                    </div>

                    <div className={cn("mt-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/80 p-3.5 text-slate-900 sm:mt-4 sm:p-4 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-white", showDemo && "lg:mt-0")}>
                      <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                        {member ? (isEn ? "Get feedback from Onie AI" : "Chấm bài với trợ lý AI Onie")
                          : (isEn ? "Free monthly feedback from Onie AI" : "Trợ lý AI Onie chấm miễn phí mỗi tháng")}
                      </p>
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        {(["Writing", "Speaking"] as const).map(skill => {
                          const count = FREE_LIMITS[skill === "Writing" ? "writing_eval" : "speaking_eval"].limit;
                          return (
                            <Link key={skill} href={skill === "Writing" ? "/writing" : "/speaking"} prefetch={false}
                              className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-white px-2 text-center text-sm font-bold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-950 dark:text-emerald-200 dark:hover:bg-emerald-950">
                              {skill}{!member && (isEn ? ` · ${count} free` : ` · ${count} lượt`)}
                              <ArrowRight aria-hidden className="size-3.5 shrink-0" />
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case "testimonials": {
        return null;
      }

      case "latestTests": {
        const latestTests = publishedTests.slice(0, limit);
        return (
          <section key={sec.id} className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2
                  className="ht-home-h2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
                  data-title-size={sec.titleSize || undefined}
                >
                  {title || t("latestTestsTitle")}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {subtitle || t("latestTestsSubtitle")}
                </p>
              </div>
              <Link
                href="/tests"
                prefetch={false}
                className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-800 hover:underline dark:text-emerald-300"
              >
                {viewAllLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {latestTests.map((test) => {
                const meta = SKILL_META[test.skill];
                const Icon = meta.icon;
                return (
                  <Card
                    key={test.id}
                    className="flex flex-col justify-between p-5 transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-bold ${meta.tone}`}
                        >
                          <Icon className="h-4 w-4" />
                          {meta.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
                          <Clock className="h-4 w-4" />
                          {test.duration_minutes}m
                        </span>
                      </div>
                      <h3 className="ht-home-h3 mt-3.5 text-base font-bold leading-snug text-slate-900 dark:text-white">
                        {isEn ? test.title_en : test.title_vi}
                      </h3>
                      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {onieFeatureText(isEn ? test.description_en : test.description_vi)}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {test.module === "academic" ? "Academic" : "General"}
                      </span>
                      <Link
                        prefetch={false}
                        href={
                          test.skill === "writing" && (test.writingExam || test.writingSource)
                            ? `/writing/${test.slug}`
                            : test.skill === "speaking" && (test.speakingExam || test.speakingSource)
                            ? `/speaking/${test.slug}`
                            : `/tests/${test.slug}`
                        }
                        className="inline-flex items-center gap-1 text-sm font-bold text-emerald-800 hover:text-emerald-900 dark:text-emerald-300"
                      >
                        {t("startTest")}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        );
      }

      case "dailyExam": {
        if (!dailyLeaderboard) return null;
        const topDaily = dailyLeaderboard.slice(0, limit);
        const primaryLabel = pickText(
          sec.ctaPrimaryVi,
          sec.ctaPrimaryEn,
          t("dailyCtaButton")
        );
        const primaryHref = safeHref(sec.ctaPrimaryHref, "/daily-exam");
        const secondaryLabel = pickText(
          sec.ctaSecondaryVi,
          sec.ctaSecondaryEn,
          t("leaderboardButton")
        );
        const secondaryHref = safeHref(sec.ctaSecondaryHref, "/leaderboard");

        return (
          <section key={sec.id} className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
            <div className="overflow-hidden rounded-3xl border border-emerald-200/80 bg-emerald-900 text-white shadow-sm dark:border-emerald-900">
              <div className="grid grid-cols-1 gap-8 p-5 sm:p-10 lg:grid-cols-12 lg:items-center">
                <div className="min-w-0 lg:col-span-7 space-y-4">
                  <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-emerald-50">
                    <Flame className="h-4 w-4 text-amber-300" />
                    <span>
                      {isEn
                        ? `Vietnam Date (UTC+7): ${vnToday}`
                        : `Ngày thi Việt Nam (UTC+7): ${vnToday}`}
                    </span>
                  </div>
                  <h2
                    className="ht-home-h2 text-2xl font-bold tracking-tight sm:text-3xl"
                    data-title-size={sec.titleSize || undefined}
                  >
                    {title || t("dailyCtaTitle")}
                  </h2>
                  <p className="text-sm leading-relaxed text-emerald-50 sm:text-base">
                    {subtitle || t("dailyCtaSubtitle")}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {primaryLabel && (
                      <Link
                        href={primaryHref}
                        className={cn(
                          buttonVariants({ size: "lg" }),
                          "h-auto min-h-12 max-w-full whitespace-normal bg-white px-5 py-2.5 text-center text-emerald-900 hover:bg-emerald-50"
                        )}
                      >
                        <span>{primaryLabel}</span>
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </Link>
                    )}
                    {secondaryLabel && (
                      <Link
                        href={secondaryHref}
                        className={cn(
                          buttonVariants({ size: "lg", variant: "outline" }),
                          "h-auto min-h-12 max-w-full whitespace-normal border-emerald-400/50 bg-transparent px-5 py-2.5 text-center text-white hover:bg-white/10"
                        )}
                      >
                        <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
                        <span>{secondaryLabel}</span>
                      </Link>
                    )}
                  </div>
                </div>

                <div className="min-w-0 lg:col-span-5">
                  <div className="rounded-2xl bg-white/10 p-5 backdrop-blur-xs">
                    <div className="flex items-center justify-between text-sm font-semibold text-emerald-50">
                      <span>{isEn ? "Today's Top Scorers" : "Top dẫn đầu hôm nay"}</span>
                      <span>{isEn ? "Score · Time" : "Điểm · Thời gian"}</span>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {topDaily.length === 0 ? (
                        <div className="rounded-xl bg-white/10 px-4 py-4 text-sm text-emerald-50">
                          {isEn
                            ? "No submissions yet today. Take today's 15-minute sprint to claim the #1 spot!"
                            : "Chưa có thí sinh nộp bài hôm nay. Hãy tham gia thử thách 15 phút để trở thành người dẫn đầu đầu tiên!"}
                        </div>
                      ) : (
                        topDaily.map((entry, idx) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between rounded-xl bg-white/10 px-3.5 py-2.5 text-sm"
                          >
                            <div className="flex items-center gap-3">
                              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-300/20 text-sm font-bold text-amber-200">
                                #{idx + 1}
                              </span>
                              <span className="font-semibold">{entry.display_name}</span>
                            </div>
                            <span className="text-sm font-medium text-emerald-50">
                              {entry.raw_score}/{entry.max_score} ·{" "}
                              {formatDuration(entry.duration_seconds)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case "writingExercises": {
        const items = writingExercises.slice(0, limit);
        return (
          <HorizontalCarouselSection
            key={sec.id}
            title={title || t("writingExercisesTitle")}
            subtitle={subtitle || t("writingExercisesSubtitle")}
            viewAllHref="/writing/exercises"
            viewAllLabel={viewAllLabel}
            titleSize={sec.titleSize}
          >
            {items.map((ex) => (
              <Link
                key={ex.id}
                href={`/writing/exercises?slug=${ex.slug}`}
                prefetch={false}
                className="min-w-[300px] max-w-[340px] shrink-0 snap-start"
              >
                <Card className="h-full p-5 transition hover:border-emerald-300 hover:shadow-md">
                  <Badge>{ex.topic}</Badge>
                  <h3 className="ht-home-h3 mt-3 text-base font-bold text-slate-900 dark:text-white">
                    {isEn ? ex.title_en : ex.title_vi}
                  </h3>
                  <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm italic text-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                    “{ex.sentences[0]?.weakSentence}”
                  </p>
                  <p className="mt-3 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    {ex.sentences.length} {isEn ? "guided sentences" : "câu thực hành"} ·{" "}
                    {ex.targetSkill}
                  </p>
                </Card>
              </Link>
            ))}
          </HorizontalCarouselSection>
        );
      }

      case "pronunciation": {
        const items = pronunciationSounds.slice(0, limit);
        return (
          <HorizontalCarouselSection
            key={sec.id}
            title={title || t("pronunciationTitle")}
            subtitle={subtitle || t("pronunciationSubtitle")}
            viewAllHref="/pronunciation"
            viewAllLabel={viewAllLabel}
            titleSize={sec.titleSize}
          >
            {items.map((sound) => (
              <Link
                key={sound.slug}
                href={`/pronunciation/${sound.slug}`}
                prefetch={false}
                className="min-w-[165px] shrink-0 snap-start"
              >
                <Card className="h-full p-4 text-center transition hover:border-emerald-400 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-lg font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    {sound.symbol}
                  </div>
                  <p className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                    {sound.examples[0]?.word}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {sound.examples[0]?.ipa}
                  </p>
                </Card>
              </Link>
            ))}
          </HorizontalCarouselSection>
        );
      }

      case "dictation": {
        const items = dictationLessons.slice(0, limit);
        return (
          <HorizontalCarouselSection
            key={sec.id}
            title={title || t("dictationTitle")}
            subtitle={subtitle || t("dictationSubtitle")}
            viewAllHref={listeningHubHref("dictation")}
            viewAllLabel={viewAllLabel}
            titleSize={sec.titleSize}
          >
            {items.map((lesson) => (
              <Link
                key={lesson.id}
                href={dictationLessonHref(lesson.slug)}
                prefetch={false}
                className="min-w-[290px] max-w-[330px] shrink-0 snap-start"
              >
                <Card className="h-full p-5 transition hover:border-emerald-300 hover:shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{lesson.category}</Badge>
                    <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      {lesson.accent}
                    </span>
                  </div>
                  <h3 className="ht-home-h3 mt-3 text-base font-bold text-slate-900 dark:text-white">
                    {isEn ? lesson.title_en : lesson.title_vi}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    {lesson.sentences.length}{" "}
                    {isEn ? "sentences" : "câu luyện nghe"} · {lesson.difficulty}
                  </p>
                </Card>
              </Link>
            ))}
          </HorizontalCarouselSection>
        );
      }

      case "videos": {
        const items = learnVideos.slice(0, limit);
        return (
          <HorizontalCarouselSection
            key={sec.id}
            title={title || t("videosTitle")}
            subtitle={subtitle || t("videosSubtitle")}
            viewAllHref={listeningHubHref("video")}
            viewAllLabel={viewAllLabel}
            titleSize={sec.titleSize}
          >
            {items.map((video) => (
              <Link
                key={video.id}
                href={`/videos/${video.slug}`}
                prefetch={false}
                className="group min-w-[300px] max-w-[340px] shrink-0 snap-start"
              >
                <Card className="overflow-hidden h-full transition hover:border-emerald-300 hover:shadow-md">
                  <div className="relative flex h-40 items-center justify-center overflow-hidden bg-slate-900 text-white">
                    {video.youtube_id && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={`https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`}
                        alt={isEn ? video.title_en : video.title_vi}
                        width={480}
                        height={360}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-slate-950/25 transition group-hover:bg-slate-950/15" />
                    <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600/95 shadow-lg transition group-hover:scale-105">
                      <Play className="h-5 w-5 fill-current pl-0.5" />
                    </div>
                    <span className="absolute bottom-2.5 right-2.5 z-10 rounded-md bg-black/80 px-2 py-0.5 text-sm font-semibold">
                      {video.duration_label}
                    </span>
                    <span className="absolute left-2.5 top-2.5 z-10 rounded-md bg-emerald-800/95 px-2 py-0.5 text-sm font-semibold">
                      {video.level}
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                      {isEn ? video.title_en : video.title_vi}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 line-clamp-2 dark:text-slate-300">
                      {isEn ? video.description_en : video.description_vi}
                    </p>
                  </div>
                </Card>
              </Link>
            ))}
          </HorizontalCarouselSection>
        );
      }

      case "featuredBlog": {
        const items = sortedBlogPosts.slice(0, limit);
        if (items.length === 0) return null;
        return (
          <React.Fragment key={sec.id}>
            <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
              <ForecastClusterStrip isEn={isEn} variant="blog" />
            </div>
            <HorizontalCarouselSection
              title={
                title ||
                (isEn ? "Featured IELTS Blog & Study Tips" : "Blog & Mẹo thi IELTS nổi bật")
              }
              subtitle={
                subtitle ||
                (isEn
                  ? "Practical strategies, band-boosting tips, and study roadmaps curated by Ôn IELTS."
                  : "Chiến thuật phòng thi, lộ trình tự học và kinh nghiệm tăng Band được chọn lọc.")
              }
              viewAllHref="/blog"
              viewAllLabel={viewAllLabel}
              titleSize={sec.titleSize}
            >
              {items.map(oniePost).map((post) => (
                <Link
                  key={post.id}
                  href={`/blog/${post.slug}`}
                  prefetch={false}
                  className="min-w-[300px] max-w-[340px] shrink-0 snap-start"
                >
                  <Card className="flex h-full flex-col justify-between overflow-hidden transition hover:border-emerald-300 hover:shadow-md">
                    <div>
                      <BlogCover
                        coverImageUrl={post.cover_image_url}
                        alt={
                          post.seo_meta?.coverImageAlt ||
                          (isEn ? post.title_en : post.title_vi)
                        }
                        title={isEn ? post.title_en : post.title_vi}
                        category={post.category}
                        slug={post.slug}
                        isEn={isEn}
                        variant="compact"
                        loading="lazy"
                      />
                      <div className="p-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary">{post.category}</Badge>
                            {post.is_featured && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                                <Star className="h-3.5 w-3.5 fill-current" />
                                {isEn ? "Featured" : "Nổi bật"}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
                            <Clock className="h-3.5 w-3.5" />
                            {post.read_minutes} {isEn ? "min" : "phút"}
                          </span>
                        </div>
                        <h3 className="mt-2.5 line-clamp-2 text-base font-bold leading-snug text-slate-900 dark:text-white">
                          {isEn ? post.title_en : post.title_vi}
                        </h3>
                        <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
                          {isEn ? post.excerpt_en : post.excerpt_vi}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm dark:border-slate-800">
                      <span className="truncate text-slate-600 dark:text-slate-300">{post.author_name}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300">
                        {isEn ? "Read" : "Đọc bài"} <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </HorizontalCarouselSection>
          </React.Fragment>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="min-h-[calc(100svh-4rem)] pb-12">
      {enabledSections.map((sec) => (
        <React.Fragment key={sec.id}>
          {renderSection(sec)}
          {sec.id === "hero" && (
            <section
              aria-labelledby="home-daily-utilities-heading"
              className="border-b border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40"
            >
              <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
                <div className="mb-5">
                  <h2
                    id="home-daily-utilities-heading"
                    className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white"
                  >
                    {isEn ? "Daily Warmup & Study Habits" : "Khởi động & Nhiệm vụ mỗi ngày"}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {isEn
                      ? "Spend 2 minutes warming up and keeping your study streak with Onie."
                      : "Dành 2 phút khởi động nhẹ và giữ nhịp học đều đặn cùng Onie."}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="min-w-0 lg:col-span-7">
                    <DailyWarmupCard
                      vnDate={dailyWarmup.vnDate}
                      puzzleNumber={dailyWarmup.puzzleNumber}
                      questions={publicWarmupQuestions}
                      isEn={isEn}
                      isAuthenticated={Boolean(authState.user)}
                    />
                  </div>
                  <div className="min-w-0 lg:col-span-5">
                    <OnieCompanionCard
                      vnDate={dailyWarmup.vnDate}
                      streakCount={Number(authState.user?.streak_count ?? 0)}
                      initialWarmupDone={userActiveToday}
                      isEn={isEn}
                      isAuthenticated={Boolean(authState.user)}
                    />
                  </div>
                </div>

                {/* Grouped Quick Quizzes & Secondary Utilities */}
                <div className="mt-8 border-t border-slate-200/80 pt-7 dark:border-slate-800">
                  <div className="mb-4">
                    <h3 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                      {isEn ? "Quick Quizzes & Study Utilities" : "Quiz nhanh & Tiện ích bổ trợ"}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {isEn
                        ? "Optional short quizzes, spaced-repetition vocabulary review, and monthly progress recaps."
                        : "Các mini-quiz, trạm ôn từ vựng và tổng kết tiến độ hỗ trợ thêm ngoài bài thi chính."}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    <Link
                      href="/vocabulary"
                      prefetch={false}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 transition hover:border-emerald-500 sm:col-span-2 lg:col-span-3 dark:border-emerald-800 dark:bg-emerald-950/40"
                    >
                      <BookOpen className="h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-300" />
                      <div className="flex-1">
                        <p className="font-bold text-emerald-900 dark:text-emerald-200">
                          {isEn ? "Reading Vocabulary with Onie" : "Săn từ cùng Onie"}
                        </p>
                        <p className="text-sm text-slate-700 dark:text-slate-300">
                          {isEn ? "Cambridge 21 · 50 words per passage, flashcards and quizzes" : "Cambridge 21 · Mỗi bài đọc có 50 từ, flashcard và quiz."}
                        </p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-emerald-700 transition group-hover:translate-x-1 dark:text-emerald-300" />
                    </Link>
                    <Link
                      href="/he-ielts"
                      prefetch={false}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-2xs transition hover:border-emerald-400 hover:bg-emerald-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          {isEn ? "90s Free Quiz" : "Mini-test 90 giây · Miễn phí"}
                        </span>
                        <p className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                          {isEn
                            ? "Which IELTS Learner Archetype Are You?"
                            : "Bạn thuộc hệ người ôn IELTS nào?"}
                        </p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {isEn
                            ? "No sign-in · 6 fun traps · Shareable 9:16 Story"
                            : "Không cần đăng nhập · 6 câu cực vui · Tải Story 9:16"}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-0.5 dark:text-emerald-300" />
                    </Link>

                    <Link
                      href="/flashcards"
                      rel="nofollow"
                      prefetch={false}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-2xs transition hover:border-teal-400 hover:bg-teal-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-700"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-sm font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                          {isEn ? "VocabLoop · FSRS 4-Level" : "VocabLoop · FSRS 4 cấp độ"}
                        </span>
                        <p className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                          {isEn ? "3-Min IELTS Vocab Charging Station" : "Trạm Sạc Từ IELTS trong 3 phút"}
                        </p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {isEn
                            ? "Memory energy bar, 8s Speed Recall & Onie Keyword cues"
                            : "Pin năng lượng, Speed Recall 8s & cứu trợ Keyword"}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-teal-800 transition-transform group-hover:translate-x-0.5 dark:text-teal-300" />
                    </Link>

                    <Link
                      href="/wrapped"
                      rel="nofollow"
                      prefetch={false}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-2xs transition hover:border-amber-400 hover:bg-amber-50/30 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-700 sm:col-span-2 lg:col-span-1"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          {isEn ? "Monthly Story Recap" : "Tổng kết tháng · Story 9:16"}
                        </span>
                        <p className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
                          {isEn ? "Your Monthly IELTS Wrapped" : "IELTS Wrapped tháng này của bạn"}
                        </p>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                          {isEn
                            ? "Peak study hours, best skill, stubborn vocab & share card"
                            : "Khung giờ vàng, kỹ năng cày mạnh nhất & từ cứng đầu nhất"}
                        </p>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-amber-800 transition-transform group-hover:translate-x-0.5 dark:text-amber-300" />
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}
