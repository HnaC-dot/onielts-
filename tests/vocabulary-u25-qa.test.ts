import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { catalog, totalEntries } from "@/app/vocabulary/catalog";
import {
  frequent,
  labels,
  labelsEn,
  lessons,
  normal,
  search,
  subjects,
  words,
} from "@/app/vocabulary/lessons";

const ROOT = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Vocabulary U25 QA regressions", () => {
  it("normalizes Vietnamese diacritics, đ/Đ, extra spaces, and nullish values safely", () => {
    expect(normal("Sức   khỏe & Đô thị")).toBe("suc khoe & do thi");
    expect(normal("Đường")).toBe("duong");
    expect(normal(null as unknown as string)).toBe("");
    expect(normal(undefined as unknown as string)).toBe("");

    const healthWord = words.find((w) => w.id === 203);
    expect(healthWord).toBeDefined();
    expect(search(healthWord!, "sinh ton")).toBe(false);
    expect(search(healthWord!, "thiet yeu")).toBe(true);
    expect(search(healthWord!, "vital")).toBe(true);
  });

  it("ensures bilingual metadata and exact highlight substrings across all 600 words", () => {
    expect(catalog.every((c) => typeof c.topicEn === "string" && c.topicEn.length > 0)).toBe(true);
    expect(subjects.every((s) => typeof s.titleEn === "string" && s.titleEn.length > 0)).toBe(true);
    expect(frequent.every((f) => typeof f.titleEn === "string" && f.titleEn.length > 0)).toBe(true);
    expect(Object.keys(labelsEn).sort()).toEqual(Object.keys(labels).sort());

    for (const w of words) {
      expect(w.source.toLowerCase()).toContain(w.phrase.toLowerCase());
      expect(w.source.toLowerCase()).toContain(w.asRead.toLowerCase());
      expect(w.phrase.toLowerCase()).toContain(w.asRead.toLowerCase());
    }
    expect(lessons).toHaveLength(12);
    expect(words).toHaveLength(totalEntries);
  });

  it("exposes vocabulary hub, notebook, VocabLoop, and all 12 Cam 21 lessons in /api/search with diacritic-insensitive matching", async () => {
    vi.doMock("@/lib/db", () => ({
      getIeltsTestSummaries: async () => [],
      getPronunciationSounds: async () => [],
      getDictationLessons: async () => [],
      getLearnVideos: async () => [],
      getBlogPosts: async () => [],
    }));
    vi.doMock("@/lib/rate-limit", () => ({
      checkRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
      getRequestClientKey: () => "test-client",
    }));

    const { GET } = await import("@/app/api/search/route");

    const res1 = await GET(new Request("http://localhost/api/search?q=tu%20vung"));
    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.results.some((r: { href: string }) => r.href === "/vocabulary")).toBe(true);

    const res2 = await GET(new Request("http://localhost/api/search?q=sugar"));
    const data2 = await res2.json();
    expect(
      data2.results.some(
        (r: { href: string }) => r.href === "/vocabulary/cambridge-21-test-1-passage-3",
      ),
    ).toBe(true);

    const res3 = await GET(new Request("http://localhost/api/search?q=vocabloop"));
    const data3 = await res3.json();
    expect(data3.results.some((r: { href: string }) => r.href === "/flashcards")).toBe(true);

    vi.doUnmock("@/lib/db");
    vi.doUnmock("@/lib/rate-limit");
  });

  it("hardens vocabulary.jsx against corrupted storage, stale modals, double auto-play, false sync toasts, and EN locale gaps", () => {
    const src = readSrc("src/app/vocabulary/vocabulary.jsx");

    // Corrupted localStorage guard
    expect(src).toContain("sanitizeVocabularyProgress");
    expect(src).toContain("mergeVocabularyProgress");
    // Debounced cloud sync & pagehide flush
    expect(src).toContain("/api/vocabulary/progress");
    expect(src).toContain("keepalive: true");
    // 1-tap optional VocabLoop unsave sync toast
    expect(src).toContain("Xóa luôn ở VocabLoop");
    expect(src).toContain("removeFromVocabLoop");
    // Mobile compact quick-flip label
    expect(src).toContain("sub-action-label");
    // Reactive Test filter with browser Back/Forward support
    expect(src).toContain("window.history.pushState");
    expect(src).toContain('window.addEventListener("popstate"');
    expect(src).not.toContain("window.history.replaceState");
    // Clickable Test breadcrumb
    expect(src).toContain("testFilter: l.testNumber");
    // Unified Notebook setTitle & truthful async VocabLoop sync toast
    expect(src).toContain("NOTEBOOK_VOCABLOOP_TITLE");
    expect(src).toContain("chưa đồng bộ được VocabLoop");
    // Monotonic modal seq key & unconditional audio cleanup on close
    expect(src).toContain("key={modal.seq}");
    expect(src).toContain("stopVocabAudio()");
    // Prevents normal-mode flip re-speaking
    expect(src).toContain("lastAutoSpokenKeyRef");
    // Mobile swipe vs click guard
    expect(src).toContain("didSwipeAtRef");
    // Dynamic quiz score message (no hardcoded 'cả năm') & keyboard shortcuts
    expect(src).not.toContain("cả năm cách diễn đạt");
    expect(src).toContain('["a", "b", "c", "d"]');
    // Dynamic progress calculation (no hardcoded n * 2)
    expect(src).not.toContain('n * 2 + "%"');
    // Bilingual EN/VI chrome
    expect(src).toContain("useLocale");
  });

  it("provides full dark mode, accurate sticky header clearances, and 3D flip pointer safety in vocabulary.css", () => {
    const css = readSrc("src/app/vocabulary/vocabulary.css");

    // Dark mode rules & readable mark contrast
    expect(css).toContain(".dark #vocabulary-app {");
    expect(css).toContain(".dark #vocabulary-app mark {");
    expect(css).toContain(".dark #vocabulary-app .modal {");
    expect(css).toContain(".dark #vocabulary-app .flip-front {");
    expect(css).toContain(".dark #vocabulary-app .flip-back {");
    // Sticky offsets clear SiteHeader (64px) + subheader (56px)
    expect(css).toContain("scroll-margin-top: 136px;");
    expect(css).toContain("top: 136px;");
    // 3D flip pointer safety & mobile scroll ergonomics
    expect(css).toContain("pointer-events: none;");
    expect(css).toContain("touch-action: pan-y;");
    // Prevent horizontal overflow in breadcrumb and paraphrase grid
    expect(css).toContain("grid-template-columns: 61px minmax(0, 1fr) 24px minmax(0, 1fr) 20px;");
  });

  it("keeps VocabLoop handoff, active menu state, and copy synced across site-header and flashcards", () => {
    const headerSrc = readSrc("src/components/site-header.tsx");
    const fcPageSrc = readSrc("src/app/flashcards/page.tsx");
    const fcClientSrc = readSrc("src/components/flashcards-client.tsx");

    expect(headerSrc).toContain("includeFlashcardsInVocab");
    expect(fcPageSrc).toContain("totalEntries");
    expect(fcPageSrc).not.toContain("150 từ Cambridge 21");
    expect(fcPageSrc).toContain('key={`${initialTab}:${initialSetId ?? "all"}`}');
    expect(fcClientSrc).toContain("lastAutoSpokenKeyRef");
  });

  it("sanitizes and merges cloud + local vocabulary progress non-destructively", async () => {
    const {
      sanitizeVocabularyProgress,
      mergeVocabularyProgress,
    } = await import("@/lib/vocabulary-progress");

    const dirty = sanitizeVocabularyProgress({
      saved: [101, "bad", 101, -5],
      sets: ["p1", "", 99],
      known: null,
      quiz: [{ title: "Test 1", score: 5, n: 5 }, { title: 123 }],
      days: ["2026-12-21", "not-a-date"],
      recent: 999,
    });
    expect(dirty).toEqual({
      saved: [101],
      sets: ["p1"],
      known: [],
      quiz: [{ title: "Test 1", score: 5, n: 5 }],
      days: ["2026-12-21"],
      recent: 0,
    });

    const merged = mergeVocabularyProgress(
      {
        saved: [101, 102],
        sets: ["p1"],
        known: [101],
        quiz: [{ title: "T1", score: 4, n: 5 }],
        days: ["2026-12-20"],
        recent: 2,
      },
      {
        saved: [102, 203],
        sets: ["p2"],
        known: [203],
        quiz: [
          { title: "T2", score: 5, n: 5 },
          { title: "T1", score: 4, n: 5 },
        ],
        days: ["2026-12-21"],
        recent: 3,
      }
    );
    expect(merged.saved).toEqual([101, 102, 203]);
    expect(merged.sets).toEqual(["p1", "p2"]);
    expect(merged.known).toEqual([101, 203]);
    expect(merged.days).toEqual(["2026-12-20", "2026-12-21"]);
    expect(merged.recent).toBe(3);
    expect(merged.quiz).toHaveLength(2);
  });

  it("keeps compact mobile quick-flip icon and interactive toast action styled in CSS", () => {
    const css = readSrc("src/app/vocabulary/vocabulary.css");
    expect(css).toContain(".toast.has-action");
    expect(css).toContain(".toast-action-btn");
    expect(css).toContain(".sub-action-label");
  });
});
