import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createSupabaseAdminClient, isSupabaseConfigured } from "./supabase/server";
import { readTestIndex } from "./test-index";
import { logError } from "./logger";
import { GENERAL_AI_TOOLS } from "./ai-tools-config";
import {
  getBlogPosts,
  isHiddenIncompleteDemoTest,
  getConversationTopics,
  getCourses,
  getDictationLessons,
  getIeltsTestSummaries,
  getLearnVideos,
  getPronunciationSounds,
  getWritingExercises,
} from "./db";
import type { IeltsTest } from "./types";

export interface PlatformCounts {
  publishedTestCount: number;
  readingTestCount: number;
  listeningTestCount: number;
  writingTestCount: number;
  speakingTestCount: number;
  totalObjectiveQuestions: number;
  maxObjectiveQuestionsPerTest: number;
  aiGeneralToolCount: number;
  /** GENERAL_AI_TOOLS + Text-to-Speech + Band Calculator (shown on /tools) */
  toolsHubCount: number;
  /** Tools Hub + Mentor AI (shown on homepage Learning Tools grid) */
  homeToolsCount: number;
  courseCount: number;
  ipaSoundCount: number;
  videoCount: number;
  blogPostCount: number;
  dictationCount: number;
  conversationCount: number;
  writingExerciseCount: number;
}

export function computeTestCounts(tests: Pick<IeltsTest, "skill" | "sections" | "questionCount">[]) {
  let readingTestCount = 0;
  let listeningTestCount = 0;
  let writingTestCount = 0;
  let speakingTestCount = 0;
  let totalObjectiveQuestions = 0;
  let maxObjectiveQuestionsPerTest = 0;

  for (const t of tests) {
    if (t.skill === "reading") readingTestCount += 1;
    else if (t.skill === "listening") listeningTestCount += 1;
    else if (t.skill === "writing") writingTestCount += 1;
    else if (t.skill === "speaking") speakingTestCount += 1;

    if (t.skill === "reading" || t.skill === "listening") {
      const qCount =
        t.sections.length > 0
          ? t.sections.reduce((sum, s) => sum + s.questions.length, 0)
          : Math.max(0, Number(t.questionCount ?? 0));
      totalObjectiveQuestions += qCount;
      if (qCount > maxObjectiveQuestionsPerTest) {
        maxObjectiveQuestionsPerTest = qCount;
      }
    }
  }

  return {
    publishedTestCount: tests.length,
    readingTestCount,
    listeningTestCount,
    writingTestCount,
    speakingTestCount,
    totalObjectiveQuestions,
    maxObjectiveQuestionsPerTest,
  };
}

function toolCounts() {
  const aiGeneralToolCount = GENERAL_AI_TOOLS.length;
  return { aiGeneralToolCount, toolsHubCount: aiGeneralToolCount + 2, homeToolsCount: aiGeneralToolCount + 3 };
}

async function loadPublicCounts(): Promise<PlatformCounts> {
  const db = createSupabaseAdminClient();
  if (!db) throw new Error("Public counts unavailable");

  async function countPublic(table: string) {
    const query = db!.from(table).select("id", { count: "exact", head: true });
    if (table === "blog_posts") {
      query.or("status.eq.published,and(status.eq.scheduled,scheduled_at.lte." +
        new Date().toISOString() + "),and(status.is.null,is_published.eq.true)");
    } else if (table === "conversation_topics" || table === "writing_exercises") {
      query.eq("status", "published");
    } else {
      query.eq("is_published", true);
    }
    const result = await query;
    if (result.error || result.count == null) throw new Error("Unavailable count: " + table);
    return result.count;
  }

  const [tests, courseCount, ipaSoundCount, videoCount, blogPostCount, dictationCount,
    conversationCount, writingExerciseCount] = await Promise.all([
    readTestIndex<{ slug: string; skill: IeltsTest["skill"]; question_count: string | null }>(
      db, "slug,skill,question_count:test_data->>questionCount", { published: true }),
    countPublic("courses"), countPublic("pronunciation_sounds"), countPublic("learn_videos"),
    countPublic("blog_posts"), countPublic("dictation_lessons"), countPublic("conversation_topics"),
    countPublic("writing_exercises"),
  ]);
  const visible = tests.map(t => ({ slug: t.slug, skill: t.skill,
    questionCount: Number(t.question_count) || 0, sections: [] })).filter(t => !isHiddenIncompleteDemoTest(t));
  return { ...computeTestCounts(visible), ...toolCounts(), courseCount, ipaSoundCount, videoCount,
    blogPostCount, dictationCount, conversationCount, writingExerciseCount };
}

// Cache only aggregate public numbers, never cookies, drafts or user-specific rows.
let lastGood: PlatformCounts | undefined;
export const getPlatformCounts = cache(async (): Promise<PlatformCounts> => {
  if (isSupabaseConfigured()) {
    try {
      const getCounts = unstable_cache(loadPublicCounts,
        ["platform-counts-v1", process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""], {
          revalidate: 3600,
          tags: ["catalog-tests", "catalog-blog", "catalog-videos"],
        });
      const result = await getCounts();
      lastGood = result;
      return result;
    } catch (error) {
      logError("platform.counts_unavailable", error);
      // A statistics failure must not take down the root layout.
      return lastGood ?? { ...computeTestCounts([]), ...toolCounts(), courseCount: 0, ipaSoundCount: 0,
        videoCount: 0, blogPostCount: 0, dictationCount: 0, conversationCount: 0, writingExerciseCount: 0 };
    }
  }
  const [
    tests,
    courses,
    sounds,
    videos,
    posts,
    dictations,
    conversations,
    writingExercises,
  ] = await Promise.all([
    getIeltsTestSummaries(false),
    getCourses(false),
    getPronunciationSounds(false),
    getLearnVideos(false),
    getBlogPosts(false),
    getDictationLessons(false),
    getConversationTopics(false),
    getWritingExercises(false),
  ]);

  const testStats = computeTestCounts(tests);
  return {
    ...testStats,
    ...toolCounts(),
    courseCount: courses.length,
    ipaSoundCount: sounds.length,
    videoCount: videos.length,
    blogPostCount: posts.length,
    dictationCount: dictations.length,
    conversationCount: conversations.length,
    writingExerciseCount: writingExercises.length,
  };
});
