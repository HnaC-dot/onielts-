import type { DictationLesson, LearnVideo } from "./types";
import { dictationLessonHref, type ListeningTab } from "./public-navigation";

const videoTopics = [
  {
    pattern: /\b(?:mark tilbury|money|invest|investing|income|rich|poor|financial|dropshipping|side hustle|stock|trading|business|economy|price|prices|market)\b/iu,
    vi: "Tài chính & Kinh doanh",
    en: "Finance & Business",
  },
  { pattern: /\b(?:listening|nghe)\b/iu, vi: "Luyện nghe", en: "Listening" },
  { pattern: /\b(?:pronunciation|ipa|phat am)\b/iu, vi: "Phát âm", en: "Pronunciation" },
  { pattern: /\b(?:speaking|luyen noi)\b/iu, vi: "Luyện nói", en: "Speaking" },
  { pattern: /\b(?:writing|luyen viet)\b/iu, vi: "Luyện viết", en: "Writing" },
  { pattern: /\b(?:reading|doc hieu)\b/iu, vi: "Đọc hiểu", en: "Reading" },
  { pattern: /\b(?:vocabulary|tu vung)\b/iu, vi: "Từ vựng", en: "Vocabulary" },
  { pattern: /\b(?:grammar|ngu phap)\b/iu, vi: "Ngữ pháp", en: "Grammar" },
];

function matchText(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

interface ListeningCatalogItem {
  id: string;
  title: string;
  topic: string;
  level: string;
  premium: boolean;
  href: string;
  detail: string;
  image?: string;
  duration?: string;
  search: string;
}

export function buildListeningCatalog(
  tab: ListeningTab,
  lessons: DictationLesson[],
  videos: LearnVideo[],
  isEn: boolean
): ListeningCatalogItem[] {
  if (tab === "video") {
    return videos.map((video) => {
      const title = isEn ? video.title_en || video.title_vi : video.title_vi || video.title_en;
      const description = isEn ? video.description_en || video.description_vi : video.description_vi || video.description_en;
      const topic = videoTopics.find(({ pattern }) => pattern.test(matchText(`${video.title_en} ${video.title_vi}`))) ??
        videoTopics.find(({ pattern }) => pattern.test(matchText(`${video.description_en} ${video.description_vi}`)));
      return {
        id: video.id,
        title,
        topic: topic ? (isEn ? topic.en : topic.vi) : isEn ? "General IELTS" : "IELTS tổng hợp",
        level: video.level,
        premium: Boolean(video.is_premium),
        href: `/videos/${encodeURIComponent(video.slug)}`,
        detail: description,
        image: `https://i.ytimg.com/vi/${encodeURIComponent(video.youtube_id)}/hqdefault.jpg`,
        duration: video.duration_label,
        search: `${video.title_en} ${video.title_vi} ${video.description_en} ${video.description_vi}`,
      };
    });
  }
  if (tab === "cambridge") return [];
  const lessonMode = tab === "shadowing" ? "shadowing" : "dictation";
  return lessons.filter((lesson) => lesson.sentences.length > 0).map((lesson) => ({
    id: lesson.id,
    title: isEn ? lesson.title_en || lesson.title_vi : lesson.title_vi || lesson.title_en,
    topic: lesson.category,
    level: lesson.difficulty,
    premium: Boolean(lesson.is_premium),
    href: dictationLessonHref(lesson.slug, lessonMode),
    detail: `${lesson.sentences.length} ${isEn ? "sentences" : "câu"} · ${lesson.accent}`,
    search: `${lesson.title_en} ${lesson.title_vi} ${lesson.accent}`,
  }));
}

export function filterListeningCatalog<T extends { search: string; topic: string; level: string; premium: boolean }>(
  items: T[],
  filters: { q?: string; topic?: string; level?: string; access?: string }
): T[] {
  const search = matchText(filters.q?.trim() ?? "");
  return items.filter((item) =>
    (!search || matchText(`${item.search} ${item.topic} ${item.level}`).includes(search)) &&
    (!filters.topic || item.topic === filters.topic) &&
    (!filters.level || item.level === filters.level) &&
    (filters.access !== "free" || !item.premium) &&
    (filters.access !== "premium" || item.premium)
  );
}
