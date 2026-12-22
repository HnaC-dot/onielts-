import { describe, expect, it } from "vitest";
import {
  adminListeningNavigation,
  DEFAULT_APPEARANCE_CONFIG,
  mergeAppearanceWithDefaults,
  publicFooterNavigation,
  publicHeaderNavigation,
  siteAppearanceSchema,
} from "../src/lib/appearance-shared";
import {
  DEFAULT_PUBLIC_FEATURES,
  featureApiForPath,
  hideFromPublicNavigation,
  legacyListeningRedirect,
  publicFeatureForPath,
} from "../src/lib/public-navigation";
import { buildListeningCatalog, filterListeningCatalog } from "../src/lib/listening-catalog";
import { renderBlogContentToSafeHtml } from "../src/lib/sanitize";
import type { DictationLesson, LearnVideo } from "../src/lib/types";

describe("Feature visibility and navigation", () => {
  it("defaults to enabled for a legacy saved config and keeps explicit off values", () => {
    expect(mergeAppearanceWithDefaults({ features: undefined }).features).toEqual(DEFAULT_PUBLIC_FEATURES);
    expect(siteAppearanceSchema.parse({ ...DEFAULT_APPEARANCE_CONFIG, features: undefined }).features).toEqual(DEFAULT_PUBLIC_FEATURES);
    expect(mergeAppearanceWithDefaults({ features: { ...DEFAULT_PUBLIC_FEATURES, tools: false } }).features.tools).toBe(false);
    expect(publicFeatureForPath("/courses/a-lesson")).toBe("courses");
    expect(publicFeatureForPath("/conversations")).toBe("conversations");
    expect(publicFeatureForPath("/tools/text-to-speech")).toBe("tools");
    expect(publicFeatureForPath("/mentor")).toBe("tools");
    expect(publicFeatureForPath("/toolshed")).toBeUndefined();
    expect(publicFeatureForPath("/band-calculator")).toBeUndefined();
    expect(featureApiForPath("/api/mentor/chat")).toBe("tools");
    expect(featureApiForPath("/api/tts")).toBeUndefined();
  });

  it("filters old CMS links and combines legacy listening entries without mutating settings", () => {
    const base = DEFAULT_APPEARANCE_CONFIG.menus;
    const item = base.publicHeader[0];
    const legacy = [
      { ...item, children: [...(item.children ?? []), { id: "cta", labelVi: "Mentor", labelEn: "Mentor", href: "https://onielts.vn/mentor?q=1", visible: true }] },
      ...["/courses", "/conversations", "/tools", "/dictation", "/videos"].map(href => ({ ...item, id: href, href, children: [] })),
    ];
    const copy = structuredClone(legacy);
    const header = publicHeaderNavigation(legacy);
    expect(header.map(({ href }) => href)).toEqual(["/tests/reading", "/luyen-nghe"]);
    expect(header[1].labelVi).toBe("Chép chính tả");
    expect(header[0].children?.some(({ id }) => id === "cta")).toBe(false);
    expect(legacy).toEqual(copy);

    const legacyVerboseListening = publicHeaderNavigation([
      {
        id: "hdr-listening",
        labelVi: "Video chép chính tả",
        labelEn: "Video Dictation",
        href: "/luyen-nghe",
        icon: "Video",
        visible: true,
        children: [],
      },
    ]);
    expect(legacyVerboseListening[0].labelVi).toBe("Chép chính tả");
    const footer = publicFooterNavigation(base.publicFooter);
    expect(footer.flatMap(({ links }) => links).some(({ href }) => href === "/band-calculator")).toBe(true);
    expect(hideFromPublicNavigation("https://other.example/tools")).toBe(false);
    const html = renderBlogContentToSafeHtml('<p><a href="/courses/demo">Bài học</a> và <a href="/tests">Đề thi</a></p>', (href) => !hideFromPublicNavigation(href));
    expect(html).toContain("Bài học");
    expect(html).not.toContain('href="/courses/demo"');
    expect(html).toContain('href="/tests"');
  });

  it("groups existing admin content links while retaining their routes", () => {
    const groups = structuredClone(DEFAULT_APPEARANCE_CONFIG.menus.adminSidebar);
    const children = groups.find(g => g.id === "grp-listening")!.items;
    const legacy = [
      ...groups.filter(g => g.id !== "grp-listening"),
      { id: "grp-learning", labelVi: "Học tập", labelEn: "Learning", visible: true, isSystem: true, items: [...children] },
    ];
    const result = adminListeningNavigation(legacy);
    expect(result.find(g => g.id === "grp-listening")?.items.map(i => i.href)).toEqual(["/admin/videos"]);
    expect(result.find(g => g.id === "grp-learning")?.items).not.toContainEqual(children[0]);
  });

  it("redirects only the legacy indexes and retains a canonical lesson URL", () => {
    expect(legacyListeningRedirect("/dictation", new URLSearchParams())).toBe("/luyen-nghe?tab=dictation");
    expect(legacyListeningRedirect("/dictation", new URLSearchParams("mode=shadowing&utm_source=lesson"))).toBe("/luyen-nghe?utm_source=lesson&tab=shadowing");
    expect(legacyListeningRedirect("/videos", new URLSearchParams())).toBe("/luyen-nghe?tab=video");
    expect(legacyListeningRedirect("/dictation", new URLSearchParams("lesson=visit"))).toBeUndefined();
    expect(legacyListeningRedirect("/videos/visit", new URLSearchParams())).toBeUndefined();
  });
});

describe("Listening catalog", () => {
  const lesson: DictationLesson = {
    id: "lesson", slug: "library", title_vi: "Thư viện", title_en: "At the library",
    category: "Education", difficulty: "A2", accent: "en-GB",
    sentences: [{ id: "sentence", text: "Hello", translation_vi: "Xin chào" }],
  };
  const video: LearnVideo = {
    id: "video", slug: "speaking", title_vi: "Luyện nói", title_en: "Speaking practice",
    description_vi: "", description_en: "", youtube_id: "abc", level: "B2",
    duration_label: "5:00", is_premium: true, transcript: [],
  };

  it("uses existing lesson detail URLs and supports topic, level, access and accent-insensitive queries", () => {
    const lessons = buildListeningCatalog("shadowing", [lesson], [], false);
    const videos = buildListeningCatalog("video", [], [video], false);
    expect(lessons[0].href).toBe("/dictation?lesson=library&mode=shadowing");
    expect(videos[0].href).toBe("/videos/speaking");
    expect(videos[0].topic).toBe("Luyện nói");
    const items = [...lessons, ...videos];
    expect(filterListeningCatalog(items, { q: "thu vien", access: "free", topic: "Education", level: "A2" })).toEqual(lessons);
    expect(filterListeningCatalog(items, { access: "premium", level: "B2" })).toEqual(videos);
  });
});
