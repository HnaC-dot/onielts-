import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetCurrentUser = vi.fn<() => Promise<unknown>>(async () => null);
const mockBumpUserStreak = vi.fn<(userId: string, vnToday: string) => Promise<void>>(
  async () => {}
);

vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

vi.mock("@/lib/db", () => ({
  bumpUserStreak: (userId: string, vnToday: string) => mockBumpUserStreak(userId, vnToday),
}));

import {
  buildActivityHeatmap,
  buildDailyQuests,
  getDailyWarmupForDate,
  gradeDailyWarmup,
  resolveOnieMood,
} from "@/lib/daily-warmup";
import { GET as getDailyWarmup, POST as postDailyWarmup } from "@/app/api/daily-warmup/route";
import { DailyWarmupCard } from "@/components/habit/daily-warmup-card";
import { OnieCompanionCard } from "@/components/habit/onie-companion-card";
import { ActivityHeatmapCard } from "@/components/progress/activity-heatmap-card";

const ROOT = process.cwd();

describe("Habit Loop V1 — Daily 2-Minute IELTS Bite", () => {
  it("returns 3 distinct categories per day and rotates across calendar days", () => {
    const day1 = getDailyWarmupForDate("2026-12-16");
    const day2 = getDailyWarmupForDate("2026-12-17");

    expect(day1.questions).toHaveLength(3);
    expect(day1.questions.map((q) => q.category)).toEqual([
      "tfng_trap",
      "writing_upgrade",
      "paraphrase_trap",
    ]);
    expect(day2.puzzleNumber).toBe(day1.puzzleNumber + 1);
    expect(day2.questions[0].id).not.toBe(day1.questions[0].id);
  });

  it("grades answers accurately and builds Wordle-style share grid", () => {
    const set = getDailyWarmupForDate("2026-12-16");
    const [q1, q2, q3] = set.questions;

    const graded = gradeDailyWarmup("2026-12-16", {
      [q1.id]: q1.correctOptionId,
      [q2.id]: q2.correctOptionId,
      [q3.id]: "WRONG_CHOICE",
    });

    expect(graded.score).toBe(2);
    expect(graded.total).toBe(3);
    expect(graded.shareGrid).toBe("🟩🟩🟥");
    expect(graded.shareTextVi).toContain("2/3 câu đúng");
    expect(graded.shareTextEn).toContain("2/3 correct");
  });

  it("API GET hides answer keys and POST enforces CSRF + grades submissions", async () => {
    const getRes = await getDailyWarmup();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.questions).toHaveLength(3);
    expect(getData.questions[0].correctOptionId).toBeUndefined();

    const badOriginReq = new Request("https://onielts.vn/api/daily-warmup", {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ answers: {} }),
    });
    expect((await postDailyWarmup(badOriginReq)).status).toBe(403);

    const todaySet = getDailyWarmupForDate(getData.vnDate);
    const answers = Object.fromEntries(
      todaySet.questions.map((q) => [q.id, q.correctOptionId])
    );
    const okReq = new Request("https://onielts.vn/api/daily-warmup", {
      method: "POST",
      headers: {
        origin: "https://onielts.vn",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.77",
      },
      body: JSON.stringify({ answers }),
    });
    const okRes = await postDailyWarmup(okReq);
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.ok).toBe(true);
    expect(okJson.result.score).toBe(3);
    expect(okJson.result.shareGrid).toBe("🟩🟩🟩");
    expect(okJson.streakSaved).toBe(false);

    // Signed-in learner saves Streak via bumpUserStreak
    mockGetCurrentUser.mockResolvedValueOnce({
      id: "user-habit-1",
      streak_count: 5,
      last_active_date: "2026-01-01",
    });
    const signedInReq = new Request("https://onielts.vn/api/daily-warmup", {
      method: "POST",
      headers: {
        origin: "https://onielts.vn",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.78",
      },
      body: JSON.stringify({ answers }),
    });
    const signedInRes = await postDailyWarmup(signedInReq);
    expect(signedInRes.status).toBe(200);
    const signedInJson = await signedInRes.json();
    expect(signedInJson.streakSaved).toBe(true);
    expect(mockBumpUserStreak).toHaveBeenCalledWith("user-habit-1", getData.vnDate);
  });
});

describe("Habit Loop V1 — Onie Companion Moods & 3 Daily Quests", () => {
  it("resolves all 6 real Onie mascot poses and every referenced image asset exists on disk", () => {
    const cases = [
      resolveOnieMood({ energyPercent: 0, streakCount: 0, isLateEvening: false }),
      resolveOnieMood({ energyPercent: 0, streakCount: 5, isLateEvening: true }),
      resolveOnieMood({ energyPercent: 45, streakCount: 2 }),
      resolveOnieMood({ energyPercent: 100, streakCount: 1 }),
      resolveOnieMood({ energyPercent: 100, streakCount: 4 }),
      resolveOnieMood({ energyPercent: 100, streakCount: 9 }),
    ];

    expect(cases.map((c) => c.pose)).toEqual([
      "sleep",
      "blush",
      "reading",
      "celebrate",
      "milk-tea",
      "football",
    ]);

    for (const c of cases) {
      const diskPath = path.join(ROOT, "public", c.imageSrc.replace(/^\//, ""));
      expect(fs.existsSync(diskPath), `Missing mascot image ${c.imageSrc}`).toBe(true);
    }
  });

  it("computes Daily Quest XP and energy percent accurately", () => {
    expect(
      buildDailyQuests({ warmupDone: false, practiceDone: false, breakthroughDone: false })
        .energyPercent
    ).toBe(0);

    const partial = buildDailyQuests({
      warmupDone: true,
      practiceDone: true,
      breakthroughDone: false,
    });
    expect(partial.earnedXp).toBe(70);
    expect(partial.completedCount).toBe(2);
    expect(partial.energyPercent).toBe(47);

    const full = buildDailyQuests({
      warmupDone: true,
      practiceDone: true,
      breakthroughDone: true,
    });
    expect(full.earnedXp).toBe(150);
    expect(full.energyPercent).toBe(100);
  });
});

describe("Habit Loop V1 — 12-Week Consistency Heatmap & Component SSR", () => {
  it("builds an 84-day Vietnam-timezone heatmap with intensity levels and longest run", () => {
    const heatmap = buildActivityHeatmap(
      [
        "2026-12-14T02:00:00Z", // 2026-12-14 VN (1)
        "2026-12-15T10:00:00Z", // 2026-12-15 VN (2)
        "2026-12-15T14:00:00Z",
        "2026-12-16T05:00:00Z", // 2026-12-16 VN (3)
        "2026-12-16T06:00:00Z",
        "2026-12-16T07:00:00Z",
      ],
      "2026-12-16",
      12
    );

    expect(heatmap.cells).toHaveLength(84);
    expect(heatmap.activeDaysCount).toBe(3);
    expect(heatmap.longestStreakInWindow).toBe(3);
    expect(heatmap.activeToday).toBe(true);

    const todayCell = heatmap.cells[heatmap.cells.length - 1];
    expect(todayCell.date).toBe("2026-12-16");
    expect(todayCell.count).toBe(3);
    expect(todayCell.level).toBe(3);
  });

  it("renders DailyWarmupCard, OnieCompanionCard, and ActivityHeatmapCard cleanly on SSR", () => {
    const set = getDailyWarmupForDate("2026-12-16");
    const warmupHtml = renderToStaticMarkup(
      React.createElement(DailyWarmupCard, {
        vnDate: set.vnDate,
        puzzleNumber: set.puzzleNumber,
        questions: set.questions.map((q) => ({
          id: q.id,
          category: q.category,
          badgeVi: q.badgeVi,
          badgeEn: q.badgeEn,
          context: q.context,
          promptVi: q.promptVi,
          promptEn: q.promptEn,
          options: q.options,
        })),
        isEn: false,
        isAuthenticated: false,
      })
    );
    expect(warmupHtml).toContain(`Khởi động 2 phút #${set.puzzleNumber}`);
    expect(warmupHtml).toContain("3 câu bẫy IELTS siêu nhanh");

    const onieHtml = renderToStaticMarkup(
      React.createElement(OnieCompanionCard, {
        vnDate: "2026-12-16",
        streakCount: 4,
        initialWarmupDone: true,
        initialPracticeDone: true,
        initialBreakthroughDone: true,
        isEn: false,
        isAuthenticated: true,
      })
    );
    expect(onieHtml).toContain("/images/mascot/milk-tea.webp");
    expect(onieHtml).toContain("100%");
    expect(onieHtml).toContain("3 Nhiệm vụ hôm nay (3/3)");

    const heatmapHtml = renderToStaticMarkup(
      React.createElement(ActivityHeatmapCard, {
        heatmap: buildActivityHeatmap(["2026-12-16"], "2026-12-16", 12),
        isEn: false,
      })
    );
    expect(heatmapHtml).toContain("Bản đồ Chăm chỉ 12 tuần gần nhất");
    expect(heatmapHtml).toContain("Hôm nay đã tô xanh ✓");
    expect(heatmapHtml).toContain("1/84");
  });
});
