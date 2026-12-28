import { ResumeStudy } from "@/components/resume-study";
import { isGenericBlogCover } from "@/components/blog-cover";
import { onieFeatureText, onieLabel, oniePost } from "@/lib/onie-copy";
import React from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BookOpen, ChevronRight, Clock, ListChecks, MonitorPlay, Play, Trophy } from "lucide-react";
import { WidgetSlot } from "@/components/home/widget-slot";
import { SkillLinks, skills } from "@/components/home/skills";
import { StudyLinks, OnieBenefits } from "@/components/home/study-links";
import { HomeThumbnail } from "@/components/home/thumbnail";
import styles from "@/components/home/home.module.css";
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

  const hasOverride = (key: string) => Boolean(appearance.uiTexts[`home.${key}`]?.[isEn ? "en" : "vi"]?.trim());
  const renderSection = (sec: HomeSectionConfig) => {
    const defaults = DEFAULT_HOME_SECTIONS.find(section => section.id === sec.id);
    // A translated section label takes priority. Unchanged VI defaults in older
    // drafts must not override the English template or its UI text overrides.
    function sectionText(key: "title" | "subtitle" | "viewAllLabel" | "ctaPrimary" | "ctaSecondary", fallback?: string) {
      const vi = sec[`${key}Vi`];
      const en = sec[`${key}En`];
      if (isEn && en) return en === defaults?.[`${key}En`] ? fallback ?? en : en;
      if (vi && vi !== defaults?.[`${key}Vi`]) return vi;
      return fallback ?? (isEn ? defaults?.[`${key}En`] : vi) ?? "";
    }
    const title = sectionText("title");
    const subtitle = sectionText("subtitle");
    const viewAllLabel = sectionText("viewAllLabel", t("viewAll"));
    const limit = Math.max(1, Math.min(30, sec.limit || 6));

    switch (sec.id) {
      case "hero": {
        const primaryLabel = sectionText("ctaPrimary", t("ctaPrimary"));
        const primaryHref = safeHref(sec.ctaPrimaryHref, "/pricing");
        const secondaryLabel = sectionText("ctaSecondary", t("ctaSecondary"));
        const secondaryHref = safeHref(sec.ctaSecondaryHref, "/tests");
        const standardActions = primaryHref === "/pricing" && secondaryHref === "/tests"
          && ["Dùng thử Premium", "Try Premium", "Xem giá Premium", "Compare Premium plans"].includes(primaryLabel)
          && ["Làm đề miễn phí ngay", "Start a Free Test"].includes(secondaryLabel);
        const headline = sectionText("title", t("heroTitle"));
        const intro = sectionText("subtitle", t("heroSubtitle"));
        const templateIntro = !hasOverride("heroSubtitle") && intro === t("heroSubtitle");
        const member = Boolean(authState.user?.isPremium);
        const freeAction = { label: secondaryLabel, href: secondaryHref };
        const upgradeAction = member
          ? { label: isEn ? "Practise Writing" : "Luyện Writing với Onie", href: "/writing" }
          : { label: isEn ? "Compare Premium plans" : "Xem giá Premium", href: "/pricing" };
        const showDemo = demoEnabled();
        const sampleAction = { href: "/demo/writing?from=home", label: isEn ? "See a Writing sample" : "Xem bài chấm Writing mẫu" };

        const progress = { label: isEn ? "View progress" : "Xem tiến độ", href: "/progress" };
        const primary = standardActions ? freeAction : { label: primaryLabel, href: primaryHref };
        const secondary = standardActions
          ? authState.user ? progress : showDemo ? sampleAction : upgradeAction
          : freeAction;
        const facts = (
          <div className={styles.facts}>
            <Link href="/tests" prefetch={false} title={t("stats.tests")}>
              <BookOpen size={18} aria-hidden />
              {testStats.publishedTestCount} {hasOverride("stats.tests") ? t("stats.tests") : isEn ? "tests" : "đề thi"}
            </Link>
            <span title={t("stats.questions")}>
              <ListChecks size={18} aria-hidden />
              {testStats.totalObjectiveQuestions.toLocaleString(isEn ? "en-US" : "vi-VN")} {hasOverride("stats.questions") ? t("stats.questions") : isEn ? "questions" : "câu hỏi"}
            </span>
            <Link href={listeningHubHref("video")} prefetch={false}>
              <MonitorPlay size={18} aria-hidden />
              {dictationLessons.length + learnVideos.length} {isEn ? "listening lessons" : "bài nghe"}
            </Link>
            {!enabledIds.has("latestTests") && testStats.maxObjectiveQuestionsPerTest > 0 && (
              <span>{t("stats.fullFormat")} · {testStats.maxObjectiveQuestionsPerTest} {isEn ? "questions per test" : "câu mỗi đề"}</span>
            )}
          </div>
        );
        return (
          <>
            <section className={styles.hero}>
              <div className={cn(styles.wrap, styles.lead)}>
                <div className={styles.intro}>
                  <h1 className={cn("ht-home-h1", styles.title)} data-title-size={sec.titleSize || undefined}>
                    {!isEn && headline === defaults?.titleVi ? (
                      <>Ôn luyện IELTS <span className="block">thông minh cùng Onie</span></>
                    ) : headline}
                  </h1>
                  {authState.user && <ResumeStudy key={authState.user.id} owner={authState.user.id} en={isEn} placement="home" />}
                  <p data-template={templateIntro || undefined}>{intro}</p>
                  <HomeActions
                    primary={member && primary.href === "/pricing" ? upgradeAction : primary}
                    secondary={member && secondary.href === "/pricing" ? progress : secondary}
                  />
                  {facts}
                </div>
                {showDemo
                  ? <WritingPreview en={isEn} />
                  : <OnieBenefits en={isEn} member={member} withMascot hidePricing={primary.href === "/pricing" || secondary.href === "/pricing"} />}
              </div>
            </section>
            <div className={styles.wrap}>
              <SkillLinks en={isEn} counts={testStats} />
            </div>
            <section aria-labelledby="home-daily-utilities-heading" className={styles.habits}>
              <div className={styles.wrap}>
                <div className={styles.heading}>
                  <h2 className="ht-home-h2" id="home-daily-utilities-heading">
                    {isEn ? "Today’s practice" : "Góc luyện tập hôm nay"}
                  </h2>
                  <WidgetSlot name="timer" className={styles.timer} />
                </div>
                <div className={styles.practice}>
                  <DailyWarmupCard
                    vnDate={dailyWarmup.vnDate}
                    puzzleNumber={dailyWarmup.puzzleNumber}
                    questions={publicWarmupQuestions}
                    isEn={isEn}
                    isAuthenticated={Boolean(authState.user)}
                  />
                  <OnieCompanionCard
                    vnDate={dailyWarmup.vnDate}
                    streakCount={Number(authState.user?.streak_count ?? 0)}
                    initialWarmupDone={userActiveToday}
                    isEn={isEn}
                    isAuthenticated={Boolean(authState.user)}
                  />
                </div>
                {hasOverride("stats.tools") && <h3 className="ht-home-h3 mt-6">{t("stats.tools")}</h3>}
                <StudyLinks en={isEn} />
              </div>
            </section>
            {showDemo && <div className={cn(styles.wrap, styles.section)}><OnieBenefits en={isEn} member={member} /></div>}
          </>
        );
      }

      case "testimonials":
      case "tools":
        if (sec.id === "tools" && !appearance.features.tools) return null;
        return (
          <StudyLinks en={isEn} section={sec} title={title || t(sec.id === "tools" ? "toolsTitle" : "testimonialsTitle")}
            subtitle={subtitle} limit={limit} />
        );

      case "latestTests": {
        const latestTests = publishedTests.slice(0, limit);
        return (
          <section className={cn(styles.wrap, styles.section)}>
            <div className={styles.heading}>
              <div>
                <h2 className="ht-home-h2" data-title-size={sec.titleSize || undefined}>
                  {title || t("latestTestsTitle")}
                </h2>
                <p>{subtitle || t("latestTestsSubtitle")}</p>
              </div>
              <Link href="/tests" prefetch={false} className={styles.more}>
                {viewAllLabel} <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            </div>
            {latestTests.length === 0 && (
              <p className="text-muted-foreground">{isEn ? "No tests have been published yet." : "Hiện chưa có đề thi được đăng."}</p>
            )}
            {latestTests.map(test => {
              const meta = skills[test.skill];
              const href = test.skill === "writing" && (test.writingExam || test.writingSource)
                ? `/writing/${test.slug}`
                : test.skill === "speaking" && (test.speakingExam || test.speakingSource)
                ? `/speaking/${test.slug}`
                : `/tests/${test.slug}`;
              return (
                <Link key={test.id} prefetch={false} href={href} className={styles.test}>
                  <span className={cn(styles.subject, meta.tone)}>{meta.label}</span>
                  <div>
                    <h3 className="ht-home-h3">{isEn ? test.title_en : test.title_vi}</h3>
                    <p>{onieFeatureText(isEn ? test.description_en : test.description_vi)}</p>
                  </div>
                  <span>{test.module === "academic" ? "Academic" : "General"}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-4 shrink-0" aria-hidden />
                    {test.duration_minutes} {isEn ? "min" : "phút"}
                  </span>
                  <span className={styles.more}>{t("startTest")} <ChevronRight className="size-4 shrink-0" aria-hidden /></span>
                </Link>
              );
            })}
            {testStats.maxObjectiveQuestionsPerTest > 0 && (
              <p className="mt-4 text-sm text-muted-foreground">
                {t("stats.fullFormat")} · {isEn ? "Up to" : "Tối đa"} {testStats.maxObjectiveQuestionsPerTest} {isEn ? "questions per test" : "câu mỗi đề"}
              </p>
            )}
          </section>
        );
      }

      case "dailyExam": {
        if (!dailyLeaderboard) return null;
        const topDaily = dailyLeaderboard.slice(0, limit);
        const primaryLabel = sectionText("ctaPrimary", t("dailyCtaButton"));
        const secondaryLabel = sectionText("ctaSecondary", t("leaderboardButton"));
        return (
          <section className={cn(styles.wrap, styles.section)}>
            <div className={styles.daily}>
              <div>
                <time dateTime={vnToday} className="text-sm font-semibold">
                  {new Date(vnToday).toLocaleDateString(isEn ? "en-GB" : "vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "long" })} (UTC+7)
                </time>
                <h2 className="ht-home-h2 mt-3" data-title-size={sec.titleSize || undefined}>
                  {title || t("dailyCtaTitle")}
                </h2>
                <p className="mt-3 leading-relaxed">{subtitle || t("dailyCtaSubtitle")}</p>
                <div className={styles.actions}>
                  <Link href={safeHref(sec.ctaPrimaryHref, "/daily-exam")} className="inline-flex items-center bg-surface font-semibold text-foreground hover:underline">
                    {primaryLabel}
                  </Link>
                  <Link href={safeHref(sec.ctaSecondaryHref, "/leaderboard")} className="inline-flex items-center font-semibold">{secondaryLabel}</Link>
                </div>
              </div>
              <div>
                <h3 className="ht-home-h3 flex items-center gap-2">
                  <Trophy className="size-5" aria-hidden />
                  {isEn ? "Today’s top scorers" : "Dẫn đầu hôm nay"}
                </h3>
                <p className="mt-2 text-sm">{isEn ? "Score and time" : "Điểm và thời gian"}</p>
                {topDaily.length ? (
                  <ol className="mt-3">
                    {topDaily.map((entry, idx) => (
                      <li key={entry.id} className="flex flex-wrap justify-between gap-2 border-t border-current/20 py-3 text-sm">
                        <span>#{idx + 1} {entry.display_name}</span>
                        <span className="tabular-nums">{entry.raw_score}/{entry.max_score} · {formatDuration(entry.duration_seconds)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-4">{isEn ? "No submissions yet today." : "Chưa có lượt nộp bài nào hôm nay."}</p>
                )}
              </div>
            </div>
          </section>
        );
      }

      case "writingExercises":
      case "pronunciation":
      case "dictation":
      case "videos":
      case "featuredBlog": {
        const isBlog = sec.id === "featuredBlog";
        const collections = {
          writingExercises: { href: "/writing/exercises", title: t("writingExercisesTitle"), subtitle: t("writingExercisesSubtitle") },
          pronunciation: { href: "/pronunciation", title: t("pronunciationTitle"), subtitle: t("pronunciationSubtitle") },
          dictation: { href: listeningHubHref("dictation"), title: t("dictationTitle"), subtitle: t("dictationSubtitle") },
          videos: { href: listeningHubHref("video"), title: t("videosTitle"), subtitle: t("videosSubtitle") },
          featuredBlog: { href: "/blog", title: isEn ? "IELTS study tips" : "Kinh nghiệm luyện thi IELTS", subtitle: "" },
        };
        const collection = collections[sec.id];
        const items = () => {
          switch (sec.id) {
            case "writingExercises":
              return writingExercises.slice(0, limit).map(ex => (
                <Link key={ex.id} href={`/writing/exercises?slug=${ex.slug}`} prefetch={false} className={styles.lesson}>
                  <span className={styles.meta}>{ex.topic}</span>
                  <h3 className="ht-home-h3">{isEn ? ex.title_en : ex.title_vi}</h3>
                  {ex.sentences[0] && <p lang="en" className="italic">“{ex.sentences[0].weakSentence}”</p>}
                  <small>{ex.sentences.length} {isEn ? "sentences" : "câu thực hành"} · {ex.targetSkill}</small>
                </Link>
              ));
            case "pronunciation":
              return pronunciationSounds.slice(0, limit).map(sound => (
                <Link key={sound.slug} href={`/pronunciation/${sound.slug}`} prefetch={false}>
                  <strong>{sound.symbol}</strong>
                  <h3 className="ht-home-h3" lang="en">{sound.examples[0]?.word}</h3>
                  <p>{sound.examples[0]?.ipa}</p>
                </Link>
              ));
            case "dictation":
              return dictationLessons.slice(0, limit).map(lesson => (
                <Link key={lesson.id} href={dictationLessonHref(lesson.slug)} prefetch={false} className={styles.lesson}>
                  <span className={styles.meta}>{lesson.category} · {lesson.accent}</span>
                  <h3 className="ht-home-h3">{isEn ? lesson.title_en : lesson.title_vi}</h3>
                  <small>{lesson.sentences.length} {isEn ? "sentences" : "câu luyện nghe"} · {lesson.difficulty}</small>
                </Link>
              ));
            case "videos":
              return learnVideos.slice(0, limit).map(video => (
                <Link key={video.id} href={`/videos/${video.slug}`} prefetch={false}>
                  <div className={styles.video}>
                    {video.youtube_id && <HomeThumbnail src={`https://i.ytimg.com/vi/${video.youtube_id}/hqdefault.jpg`} />}
                    <Play className="size-12 fill-current" aria-hidden />
                    <span className="rounded bg-black/80 px-2 py-1 text-sm">{video.duration_label}</span>
                  </div>
                  <span className={styles.meta}>{video.level}{video.is_premium && " · Premium"}</span>
                  <h3 className="ht-home-h3">{isEn ? video.title_en : video.title_vi}</h3>
                  <p>{isEn ? video.description_en : video.description_vi}</p>
                </Link>
              ));
            case "featuredBlog":
              return sortedBlogPosts.slice(0, limit).map(oniePost).map(post => (
                <Link key={post.id} href={`/blog/${post.slug}`} prefetch={false}>
                  {post.cover_image_url && !isGenericBlogCover(post.cover_image_url) && (
                    <div className={styles.cover}>
                      <BookOpen className="size-10" aria-hidden />
                      <HomeThumbnail alt={post.seo_meta?.coverImageAlt} src={post.cover_image_url} />
                    </div>
                  )}
                  <span className={styles.meta}>
                    {post.is_featured && (isEn ? "Featured · " : "Nổi bật · ")}
                    {post.category} · {post.read_minutes} {isEn ? "min" : "phút"}
                  </span>
                  <h3 className="ht-home-h3">{isEn ? post.title_en : post.title_vi}</h3>
                  <p>{isEn ? post.excerpt_en : post.excerpt_vi}</p>
                  <p className={styles.author}>{post.author_name}</p>
                </Link>
              ));
            default: return [];
          }
        };
        const entries = items();
        if (!entries.length) return null;
        return (
          <>
            {isBlog && (
              <div className={cn(styles.wrap, styles.section)}>
                <ForecastClusterStrip isEn={isEn} variant="home" />
              </div>
            )}
            <HorizontalCarouselSection
              en={isEn}
              title={title || collection.title}
              subtitle={subtitle || collection.subtitle}
              viewAllHref={collection.href}
              viewAllLabel={viewAllLabel}
              titleSize={sec.titleSize}
              compact={sec.id === "pronunciation"}
            >
              {entries}
            </HorizontalCarouselSection>
          </>
        );
      }

      // Legacy destinations remain excluded from public navigation.
      case "courses":
      case "conversations":
      default:
        return null;
    }
  };

  const sections = enabledSections.map(sec => {
    const content = renderSection(sec);
    return content && <React.Fragment key={sec.id}>{content}</React.Fragment>;
  });
  return (
    <div data-homepage="" className={styles.home}>
      {!enabledIds.has("hero") && <h1 className="sr-only">{appearance.branding.siteName}</h1>}
      {sections.some(Boolean) ? sections : (
        <p className={cn(styles.wrap, styles.section, "text-muted-foreground")}>
          {isEn ? "No content is available here yet. Choose a study activity from the menu."
            : "Trang chủ hiện chưa có nội dung. Bạn có thể chọn mục muốn học trong menu."}
        </p>
      )}
    </div>
  );
}
